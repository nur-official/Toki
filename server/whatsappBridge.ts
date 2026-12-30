import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { WebSocket, WebSocketServer } from 'ws';
import { isGeminiConfigured } from './gemini.ts';
import { handleChatMessage } from './intentAndChat.ts';
import { createRateLimiter, sanitizePlainText } from './security.ts';
import {
  formatWhatsAppCommandAck,
  formatWhatsAppHelpMessage,
  isMusicOrAudioCommand,
  isSystemControlCommand,
  isValidLinkCode,
  maskPhoneNumber,
  normalizePhoneDigits,
  parseWhatsAppCommand,
} from '../src/utils/whatsappCommands.ts';
import type { AgentMode, AiPersonality, UserMood } from '../src/types/toki.ts';
import type { VoiceCommand } from '../src/utils/voiceCommands.ts';

interface FirebaseAppletConfig {
  projectId?: string;
}

export interface WhatsAppDeviceStatus {
  isPlaying: boolean;
  trackTitle: string | null;
  trackArtist: string | null;
  volume: number;
  isMuted: boolean;
  isStandby: boolean;
  mode: AgentMode;
  uiLanguage: 'en' | 'bn';
  personality: AiPersonality;
  mood: UserMood | null;
}

export interface WhatsAppPermissions {
  allowMusicControl: boolean;
  allowAiChat: boolean;
  allowSystemControl: boolean;
  speakReplies: boolean;
}

interface WhatsAppSocket extends WebSocket {
  isAlive?: boolean;
  uid?: string;
}

interface UserSessionState {
  uid: string;
  linkedPhone: string | null;
  pendingCode: string | null;
  pendingCodeExpiresAt: number;
  permissions: WhatsAppPermissions;
  deviceStatus: WhatsAppDeviceStatus;
  sockets: Set<WhatsAppSocket>;
}

const DEFAULT_PERMISSIONS: WhatsAppPermissions = {
  allowMusicControl: true,
  allowAiChat: true,
  allowSystemControl: true,
  speakReplies: false,
};

const DEFAULT_DEVICE_STATUS: WhatsAppDeviceStatus = {
  isPlaying: false,
  trackTitle: null,
  trackArtist: null,
  volume: 85,
  isMuted: false,
  isStandby: true,
  mode: 'auto',
  uiLanguage: 'en',
  personality: 'chill',
  mood: null,
};

const LINK_CODE_TTL_MS = 10 * 60_000;
const LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PROCESSED_MSG_MAX = 500;
const PROCESSED_MSG_TTL_MS = 15 * 60_000;

const userSessions = new Map<string, UserSessionState>();
const phoneToUid = new Map<string, string>();
const codeToUid = new Map<string, { uid: string; expiresAt: number }>();
const processedWebhookIds = new Map<string, number>();

let firebaseAdminReady = false;

function ensureFirebaseAuthAdmin() {
  if (!firebaseAdminReady) {
    if (getApps().length === 0) {
      let projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
      if (!projectId) {
        try {
          const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
          const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
          projectId = cfg.projectId;
        } catch {
          // Leave undefined; verifyIdToken falls back to env
        }
      }
      initializeApp(projectId ? { projectId } : undefined);
    }
    firebaseAdminReady = true;
  }
  return getAuth();
}

function getOrCreateSession(uid: string): UserSessionState {
  let session = userSessions.get(uid);
  if (!session) {
    session = {
      uid,
      linkedPhone: null,
      pendingCode: null,
      pendingCodeExpiresAt: 0,
      permissions: { ...DEFAULT_PERMISSIONS },
      deviceStatus: { ...DEFAULT_DEVICE_STATUS },
      sockets: new Set(),
    };
    userSessions.set(uid, session);
  }
  return session;
}

function generateLinkCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += LINK_CODE_ALPHABET[bytes[i] % LINK_CODE_ALPHABET.length];
  }
  return `TOKI-${suffix}`;
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies Meta WhatsApp Cloud API X-Hub-Signature-256 against the exact raw request body.
 */
export function verifyMetaWebhookSignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined,
  appSecret: string | undefined
): boolean {
  if (!rawBody || !signatureHeader || !appSecret || !appSecret.trim()) {
    return false;
  }
  if (!signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const providedHex = signatureHeader.slice(7).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(providedHex)) {
    return false;
  }
  const expectedHex = crypto
    .createHmac('sha256', appSecret.trim())
    .update(rawBody)
    .digest('hex');
  return safeTimingEqualStrings(providedHex, expectedHex);
}

export function getWhatsAppEnvConfig() {
  const verifyToken = (process.env.WHATSAPP_VERIFY_TOKEN || '').trim();
  const appSecret = (process.env.WHATSAPP_APP_SECRET || '').trim();
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const botNumber = normalizePhoneDigits(process.env.WHATSAPP_BOT_NUMBER || '');
  return {
    verifyToken,
    appSecret,
    accessToken,
    phoneNumberId,
    botNumber: botNumber || null,
    webhookReady: Boolean(verifyToken && appSecret),
    replyApiReady: Boolean(accessToken && phoneNumberId),
    metaConfigured: Boolean(verifyToken && appSecret && accessToken && phoneNumberId),
  };
}

function pruneExpiredState() {
  const now = Date.now();
  for (const [code, entry] of codeToUid.entries()) {
    if (entry.expiresAt <= now) {
      codeToUid.delete(code);
      const sess = userSessions.get(entry.uid);
      if (sess && sess.pendingCode === code) {
        sess.pendingCode = null;
        sess.pendingCodeExpiresAt = 0;
      }
    }
  }
  for (const [id, ts] of processedWebhookIds.entries()) {
    if (now - ts > PROCESSED_MSG_TTL_MS) {
      processedWebhookIds.delete(id);
    }
  }
  if (processedWebhookIds.size > PROCESSED_MSG_MAX) {
    const oldest = Array.from(processedWebhookIds.keys()).slice(
      0,
      processedWebhookIds.size - PROCESSED_MSG_MAX
    );
    for (const id of oldest) {
      processedWebhookIds.delete(id);
    }
  }
}

function safeSendWs(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing sockets
    }
  }
}

function broadcastToUser(uid: string, payload: Record<string, unknown>): number {
  const session = userSessions.get(uid);
  if (!session) return 0;
  let delivered = 0;
  for (const sock of session.sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      safeSendWs(sock, payload);
      delivered += 1;
    }
  }
  return delivered;
}

function bindPhoneToUser(uid: string, phoneDigits: string): void {
  const session = getOrCreateSession(uid);
  if (session.linkedPhone && session.linkedPhone !== phoneDigits) {
    const prevOwner = phoneToUid.get(session.linkedPhone);
    if (prevOwner === uid) phoneToUid.delete(session.linkedPhone);
  }
  // Ensure phone belongs to only one Toki user at a time
  const existingUid = phoneToUid.get(phoneDigits);
  if (existingUid && existingUid !== uid) {
    const oldSession = userSessions.get(existingUid);
    if (oldSession && oldSession.linkedPhone === phoneDigits) {
      oldSession.linkedPhone = null;
      broadcastToUser(existingUid, {
        type: 'whatsappUnlinked',
        reason: 'relinked_elsewhere',
      });
    }
  }
  phoneToUid.set(phoneDigits, uid);
  session.linkedPhone = phoneDigits;
  if (session.pendingCode) {
    codeToUid.delete(session.pendingCode);
    session.pendingCode = null;
    session.pendingCodeExpiresAt = 0;
  }
}

function unlinkUserPhone(uid: string): void {
  const session = userSessions.get(uid);
  if (!session) return;
  if (session.linkedPhone) {
    if (phoneToUid.get(session.linkedPhone) === uid) {
      phoneToUid.delete(session.linkedPhone);
    }
    session.linkedPhone = null;
  }
  if (session.pendingCode) {
    codeToUid.delete(session.pendingCode);
    session.pendingCode = null;
    session.pendingCodeExpiresAt = 0;
  }
}

function formatStatusReply(session: UserSessionState): string {
  const st = session.deviceStatus;
  const bn = st.uiLanguage === 'bn';
  const online = session.sockets.size > 0;
  const stateLabel = st.isStandby
    ? bn
      ? 'ঘুমাচ্ছে (Standby)'
      : 'Sleeping (Standby)'
    : bn
      ? 'সজাগ ও শুনছে (Awake)'
      : 'Awake & Listening';
  const musicLine = st.trackTitle
    ? st.isPlaying
      ? bn
        ? `🎵 বাজছে: ${st.trackTitle}${st.trackArtist ? ` — ${st.trackArtist}` : ''}`
        : `🎵 Playing: ${st.trackTitle}${st.trackArtist ? ` by ${st.trackArtist}` : ''}`
      : bn
        ? `⏸️ পজ করা: ${st.trackTitle}`
        : `⏸️ Paused: ${st.trackTitle}`
    : bn
      ? '🎵 কোনো গান চলছে না'
      : '🎵 No song playing';
  const volLine = st.isMuted
    ? bn
      ? '🔇 ভলিউম: মিউট'
      : '🔇 Volume: Muted'
    : bn
      ? `🔊 ভলিউম: ${Math.round(st.volume)}%`
      : `🔊 Volume: ${Math.round(st.volume)}%`;

  return [
    online ? (bn ? '🟢 Toki অ্যাপ অনলাইন' : '🟢 Toki app online') : bn ? '🟡 Toki অ্যাপ অফলাইন' : '🟡 Toki app offline',
    `${bn ? 'অবস্থা' : 'State'}: ${stateLabel}`,
    musicLine,
    volLine,
  ].join('\n');
}

async function sendWhatsAppTextReply(toPhone: string, body: string): Promise<boolean> {
  const cfg = getWhatsAppEnvConfig();
  if (!cfg.replyApiReady) return false;
  const safePhone = normalizePhoneDigits(toPhone);
  if (!safePhone) return false;

  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: safePhone,
        type: 'text',
        text: { body: body.slice(0, 1500) },
      }),
    });
    if (!res.ok) {
      console.error('[WhatsAppSend] Graph API returned status', res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[WhatsAppSend]', err instanceof Error ? err.message : err);
    return false;
  }
}

async function executeWhatsAppMessageForUser(params: {
  uid: string;
  rawText: string;
  source: 'whatsapp' | 'tester';
  senderPhone?: string;
}): Promise<{
  handled: boolean;
  kind: string;
  reply: string;
  deliveredToDevice: boolean;
  voiceCommand?: VoiceCommand;
}> {
  const session = getOrCreateSession(params.uid);
  const lang = session.deviceStatus.uiLanguage;
  const bn = lang === 'bn';
  const parsed = parseWhatsAppCommand(params.rawText);
  const logId = `wa-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

  if (parsed.kind === 'unlink') {
    unlinkUserPhone(params.uid);
    const reply = bn
      ? 'WhatsApp অ্যাকাউন্ট Toki থেকে ডিসকানেক্ট করা হয়েছে।'
      : 'Disconnected this WhatsApp number from your Toki AI account.';
    const delivered = broadcastToUser(params.uid, {
      type: 'whatsappUnlinked',
      reason: 'whatsapp_command',
    });
    return { handled: true, kind: 'unlink', reply, deliveredToDevice: delivered > 0 };
  }

  if (parsed.kind === 'help') {
    const reply = formatWhatsAppHelpMessage(lang);
    return { handled: true, kind: 'help', reply, deliveredToDevice: session.sockets.size > 0 };
  }

  if (parsed.kind === 'status') {
    const reply = formatStatusReply(session);
    return { handled: true, kind: 'status', reply, deliveredToDevice: session.sockets.size > 0 };
  }

  if (parsed.kind === 'wake') {
    if (!session.permissions.allowSystemControl) {
      const reply = bn
        ? 'WhatsApp থেকে wake/sleep কন্ট্রোল বন্ধ রাখা হয়েছে।'
        : 'System wake/sleep control from WhatsApp is turned off in your Toki settings.';
      return { handled: true, kind: 'wake', reply, deliveredToDevice: false };
    }
    const delivered = broadcastToUser(params.uid, {
      type: 'whatsappCommand',
      logId,
      source: params.source,
      commandType: 'wake',
      text: parsed.rawText,
      reply: bn ? '☀️ Toki জেগে উঠেছে ও শুনছে!' : '☀️ Toki is awake and listening!',
    });
    const reply =
      delivered > 0
        ? bn
          ? '☀️ Toki জেগে উঠেছে ও শুনছে!'
          : '☀️ Toki is awake and listening!'
        : bn
          ? 'Toki অ্যাপ এখন খোলা নেই। অ্যাপ খোলো, তারপর আবার চেষ্টা করো।'
          : 'Your Toki app is not open right now. Open Toki to wake it up.';
    return { handled: true, kind: 'wake', reply, deliveredToDevice: delivered > 0 };
  }

  if (parsed.kind === 'voice_command' && parsed.voiceCommand) {
    const cmd = parsed.voiceCommand;
    if (isMusicOrAudioCommand(cmd) && !session.permissions.allowMusicControl) {
      const reply = bn
        ? 'WhatsApp থেকে মিউজিক ও ভলিউম কন্ট্রোল বন্ধ রাখা হয়েছে।'
        : 'Music & volume control from WhatsApp is disabled in your Toki settings.';
      return { handled: true, kind: 'blocked', reply, deliveredToDevice: false };
    }
    if (isSystemControlCommand(cmd) && !session.permissions.allowSystemControl) {
      const reply = bn
        ? 'WhatsApp থেকে অ্যাপ কন্ট্রোল বন্ধ রাখা হয়েছে।'
        : 'App control from WhatsApp is disabled in your Toki settings.';
      return { handled: true, kind: 'blocked', reply, deliveredToDevice: false };
    }

    const ack = formatWhatsAppCommandAck(cmd, lang);
    const delivered = broadcastToUser(params.uid, {
      type: 'whatsappCommand',
      logId,
      source: params.source,
      commandType: cmd.type,
      command: cmd,
      text: parsed.rawText,
      reply: ack,
    });
    const reply =
      delivered > 0
        ? ack
        : bn
          ? `${ack}\n(নোট: Toki অ্যাপটি এখন খোলা নেই, তাই সাথে সাথে বাজবে না।)`
          : `${ack}\n(Note: Your Toki app tab is not currently open.)`;
    return {
      handled: true,
      kind: cmd.type,
      reply,
      deliveredToDevice: delivered > 0,
      voiceCommand: cmd,
    };
  }

  // Normal WhatsApp chat → real Toki AI reply
  if (!session.permissions.allowAiChat) {
    const reply = bn
      ? 'WhatsApp থেকে AI চ্যাট বন্ধ রাখা হয়েছে। Toki সেটিংস থেকে চালু করো।'
      : 'AI chat replies from WhatsApp are disabled in your Toki settings.';
    return { handled: true, kind: 'blocked', reply, deliveredToDevice: false };
  }

  let replyText: string;
  if (!isGeminiConfigured()) {
    replyText = bn
      ? 'সার্ভারে GEMINI_API_KEY সেট করা নেই, তাই এখন AI উত্তর দেওয়া যাচ্ছে না।'
      : 'AI chat is not configured on the server right now (missing GEMINI_API_KEY).';
  } else {
    try {
      const aiRes = await handleChatMessage({
        message: parsed.rawText,
        mode: session.deviceStatus.mode,
        history: [],
        personality: session.deviceStatus.personality,
        mood: session.deviceStatus.mood,
      });
      replyText = aiRes.reply.trim();
    } catch (err) {
      console.error('[WhatsAppChatAI]', err instanceof Error ? err.message : err);
      replyText = bn
        ? 'দুঃখিত, এই মুহূর্তে উত্তর তৈরি করা যায়নি। একটু পর আবার চেষ্টা করো।'
        : 'Sorry, I could not generate a reply right now. Please try again in a moment.';
    }
  }

  const delivered = broadcastToUser(params.uid, {
    type: 'whatsappChat',
    logId,
    source: params.source,
    text: parsed.rawText,
    reply: replyText,
    speak: session.permissions.speakReplies,
  });

  return {
    handled: true,
    kind: 'chat',
    reply: replyText,
    deliveredToDevice: delivered > 0,
  };
}

async function verifyBearerToken(req: Request): Promise<string | null> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token || token.length > 4096) return null;
  try {
    const decoded = await ensureFirebaseAuthAdmin().verifyIdToken(token);
    return decoded.uid || null;
  } catch {
    return null;
  }
}

async function requireAuthUid(req: Request, res: Response): Promise<string | null> {
  const uid = await verifyBearerToken(req);
  if (!uid) {
    res.status(401).json({
      errorCode: 'UNAUTHORIZED',
      message: 'Please sign in to Toki Connect first.',
    });
    return null;
  }
  return uid;
}

function getRequestPublicOrigin(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export function registerWhatsAppRoutes(app: Express): void {
  const webhookLimiter = createRateLimiter({
    bucketName: 'whatsapp-webhook',
    maxRequests: 120,
    windowMs: 60_000,
  });
  const controlLimiter = createRateLimiter({
    bucketName: 'whatsapp-control',
    maxRequests: 40,
    windowMs: 60_000,
  });

  // Meta WhatsApp Cloud API webhook verification handshake
  app.get('/api/whatsapp/webhook', webhookLimiter, (req: Request, res: Response) => {
    const cfg = getWhatsAppEnvConfig();
    if (!cfg.verifyToken) {
      res.status(503).json({
        errorCode: 'WHATSAPP_NOT_CONFIGURED',
        message: 'WHATSAPP_VERIFY_TOKEN is not configured yet.',
      });
      return;
    }
    const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
    const token = typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
    const challenge = typeof req.query['hub.challenge'] === 'string' ? req.query['hub.challenge'] : '';

    if (mode === 'subscribe' && token && safeTimingEqualStrings(token, cfg.verifyToken)) {
      res.status(200).type('text/plain').send(challenge);
      return;
    }
    res.sendStatus(403);
  });

  // Meta WhatsApp Cloud API incoming messages webhook (HMAC-SHA256 verified over raw body)
  app.post('/api/whatsapp/webhook', webhookLimiter, async (req: Request, res: Response) => {
    const cfg = getWhatsAppEnvConfig();
    if (!cfg.appSecret) {
      res.status(503).json({
        errorCode: 'WHATSAPP_NOT_CONFIGURED',
        message: 'WHATSAPP_APP_SECRET is not configured yet.',
      });
      return;
    }
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const signature = req.header('X-Hub-Signature-256');
    if (!verifyMetaWebhookSignature(rawBody, signature, cfg.appSecret)) {
      res.status(401).json({ errorCode: 'INVALID_SIGNATURE', message: 'Invalid webhook signature.' });
      return;
    }

    // Acknowledge Meta promptly after signature verification
    res.sendStatus(200);
    pruneExpiredState();

    const body = req.body as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            messages?: Array<{
              id?: string;
              from?: string;
              type?: string;
              text?: { body?: string };
            }>;
          };
        }>;
      }>;
    };

    const messages: Array<{ id: string; from: string; text: string }> = [];
    for (const entry of body?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        for (const msg of change?.value?.messages ?? []) {
          if (msg?.type !== 'text') continue;
          const id = typeof msg.id === 'string' ? msg.id : '';
          const from = normalizePhoneDigits(msg.from);
          const text = sanitizePlainText(msg.text?.body ?? '', 1200);
          if (!id || !from || !text) continue;
          if (processedWebhookIds.has(id)) continue;
          processedWebhookIds.set(id, Date.now());
          messages.push({ id, from, text });
        }
      }
    }

    for (const msg of messages) {
      const parsed = parseWhatsAppCommand(msg.text);

      // Handle linking handshake first (works before phone is linked)
      if (parsed.kind === 'link' && parsed.code) {
        const entry = codeToUid.get(parsed.code);
        if (!entry || entry.expiresAt <= Date.now()) {
          await sendWhatsAppTextReply(
            msg.from,
            'That link code is invalid or expired. Generate a fresh code inside Toki → WhatsApp.'
          );
          continue;
        }
        bindPhoneToUser(entry.uid, msg.from);
        broadcastToUser(entry.uid, {
          type: 'whatsappLinked',
          phoneMasked: maskPhoneNumber(msg.from),
          phoneDigits: msg.from,
        });
        await sendWhatsAppTextReply(
          msg.from,
          '✅ Connected to your Toki AI account!\nSend "play <song>", "pause", "volume 70", "read news", "sleep", "status", or chat naturally. Send "help" for all commands.'
        );
        continue;
      }

      const linkedUid = phoneToUid.get(msg.from);
      if (!linkedUid) {
        await sendWhatsAppTextReply(
          msg.from,
          'Your WhatsApp is not linked to a Toki AI account yet.\nOpen Toki → WhatsApp, generate a link code, and send:\nLINK TOKI-XXXXXX'
        );
        continue;
      }

      const result = await executeWhatsAppMessageForUser({
        uid: linkedUid,
        rawText: msg.text,
        source: 'whatsapp',
        senderPhone: msg.from,
      });

      if (result.reply) {
        await sendWhatsAppTextReply(msg.from, result.reply);
      }
    }
  });

  // Authenticated status endpoint for the signed-in user's WhatsApp Hub UI
  app.get('/api/whatsapp/status', controlLimiter, async (req: Request, res: Response) => {
    const uid = await requireAuthUid(req, res);
    if (!uid) return;
    pruneExpiredState();
    const cfg = getWhatsAppEnvConfig();
    const session = getOrCreateSession(uid);
    const origin = getRequestPublicOrigin(req);

    res.json({
      ok: true,
      metaConfigured: cfg.metaConfigured,
      webhookReady: cfg.webhookReady,
      replyApiReady: cfg.replyApiReady,
      botPhoneNumber: cfg.botNumber,
      webhookUrl: `${origin}/api/whatsapp/webhook`,
      linkedPhoneMasked: session.linkedPhone ? maskPhoneNumber(session.linkedPhone) : null,
      isLinked: Boolean(session.linkedPhone),
      deviceOnline: session.sockets.size > 0,
      pendingCode:
        session.pendingCode && session.pendingCodeExpiresAt > Date.now()
          ? session.pendingCode
          : null,
      pendingCodeExpiresAt:
        session.pendingCode && session.pendingCodeExpiresAt > Date.now()
          ? session.pendingCodeExpiresAt
          : null,
      permissions: session.permissions,
    });
  });

  // Generate a single-use expiring link code for WhatsApp pairing
  app.post('/api/whatsapp/link-code', controlLimiter, async (req: Request, res: Response) => {
    const uid = await requireAuthUid(req, res);
    if (!uid) return;
    pruneExpiredState();
    const session = getOrCreateSession(uid);
    if (session.pendingCode) {
      codeToUid.delete(session.pendingCode);
    }
    let code = generateLinkCode();
    while (codeToUid.has(code)) {
      code = generateLinkCode();
    }
    const expiresAt = Date.now() + LINK_CODE_TTL_MS;
    session.pendingCode = code;
    session.pendingCodeExpiresAt = expiresAt;
    codeToUid.set(code, { uid, expiresAt });

    const cfg = getWhatsAppEnvConfig();
    const waDeepLink = cfg.botNumber
      ? `https://wa.me/${cfg.botNumber}?text=${encodeURIComponent(`LINK ${code}`)}`
      : null;

    res.json({
      ok: true,
      code,
      expiresAt,
      waDeepLink,
      botPhoneNumber: cfg.botNumber,
    });
  });

  // Sync a user's linked WhatsApp phone number & permissions into the live bridge (owner only)
  app.post('/api/whatsapp/link-phone', controlLimiter, async (req: Request, res: Response) => {
    const uid = await requireAuthUid(req, res);
    if (!uid) return;
    const rawPhone = req.body?.phoneNumber;
    const phoneDigits = normalizePhoneDigits(rawPhone);
    if (!phoneDigits) {
      res.status(400).json({
        errorCode: 'INVALID_PHONE',
        message: 'Enter a valid WhatsApp phone number with country code (7–16 digits).',
      });
      return;
    }
    bindPhoneToUser(uid, phoneDigits);
    const masked = maskPhoneNumber(phoneDigits);
    broadcastToUser(uid, {
      type: 'whatsappLinked',
      phoneMasked: masked,
      phoneDigits,
    });
    res.json({
      ok: true,
      linkedPhoneMasked: masked,
    });
  });

  // Disconnect WhatsApp link cleanly
  app.post('/api/whatsapp/unlink', controlLimiter, async (req: Request, res: Response) => {
    const uid = await requireAuthUid(req, res);
    if (!uid) return;
    unlinkUserPhone(uid);
    broadcastToUser(uid, { type: 'whatsappUnlinked', reason: 'manual' });
    res.json({ ok: true });
  });

  // Update WhatsApp remote-control permissions in the active bridge session
  app.post('/api/whatsapp/settings', controlLimiter, async (req: Request, res: Response) => {
    const uid = await requireAuthUid(req, res);
    if (!uid) return;
    const session = getOrCreateSession(uid);
    const body = (req.body || {}) as Partial<WhatsAppPermissions>;
    session.permissions = {
      allowMusicControl:
        typeof body.allowMusicControl === 'boolean'
          ? body.allowMusicControl
          : session.permissions.allowMusicControl,
      allowAiChat:
        typeof body.allowAiChat === 'boolean' ? body.allowAiChat : session.permissions.allowAiChat,
      allowSystemControl:
        typeof body.allowSystemControl === 'boolean'
          ? body.allowSystemControl
          : session.permissions.allowSystemControl,
      speakReplies:
        typeof body.speakReplies === 'boolean' ? body.speakReplies : session.permissions.speakReplies,
    };
    res.json({ ok: true, permissions: session.permissions });
  });

  // Owner-authenticated direct WhatsApp command runner (uses exact same pipeline as Meta webhook)
  app.post('/api/whatsapp/command', controlLimiter, async (req: Request, res: Response) => {
    const uid = await requireAuthUid(req, res);
    if (!uid) return;
    const rawText = sanitizePlainText(req.body?.text ?? '', 1200);
    if (!rawText) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'Enter a command or chat message.' });
      return;
    }

    const parsed = parseWhatsAppCommand(rawText);
    if (parsed.kind === 'link' && parsed.code) {
      const valid = isValidLinkCode(parsed.code);
      res.json({
        ok: true,
        kind: 'link',
        reply: valid
          ? 'Send this code from your WhatsApp app to the connected Toki WhatsApp number to pair automatically.'
          : 'Invalid link code format. Expected TOKI-XXXXXX.',
        deliveredToDevice: false,
      });
      return;
    }

    const result = await executeWhatsAppMessageForUser({
      uid,
      rawText,
      source: 'tester',
    });

    res.json({
      ok: true,
      ...result,
    });
  });
}

export function attachWhatsAppWebSocketServer(server: {
  on: (
    event: 'upgrade',
    listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
  ) => void;
}): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 32_000,
  });

  const heartbeat = setInterval(() => {
    for (const rawClient of wss.clients) {
      const client = rawClient as WhatsAppSocket;
      if (client.isAlive === false) {
        client.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {
        client.terminate();
      }
    }
  }, 30_000);
  heartbeat.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  server.on('upgrade', (req, socket, head) => {
    try {
      const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (parsedUrl.pathname !== '/ws/whatsapp') return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (rawWs: WebSocket) => {
    const client = rawWs as WhatsAppSocket;
    client.isAlive = true;

    const authTimeout = setTimeout(() => {
      if (!client.uid && client.readyState === WebSocket.OPEN) {
        safeSendWs(client, { type: 'error', message: 'Authentication timed out.' });
        client.close(1008, 'Auth timeout');
      }
    }, 10_000);
    authTimeout.unref?.();

    const detach = () => {
      clearTimeout(authTimeout);
      if (client.uid) {
        const session = userSessions.get(client.uid);
        session?.sockets.delete(client);
      }
    };

    client.on('pong', () => {
      client.isAlive = true;
    });
    client.on('close', detach);
    client.on('error', detach);

    client.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          idToken?: unknown;
          savedPhone?: unknown;
          permissions?: Partial<WhatsAppPermissions>;
          status?: Partial<WhatsAppDeviceStatus>;
        };

        if (msg.type === 'auth') {
          if (typeof msg.idToken !== 'string' || msg.idToken.length > 4096) {
            safeSendWs(client, { type: 'error', message: 'Invalid auth token.' });
            client.close(1008, 'Invalid token');
            return;
          }
          let uid: string;
          try {
            const decoded = await ensureFirebaseAuthAdmin().verifyIdToken(msg.idToken);
            uid = decoded.uid;
          } catch {
            safeSendWs(client, { type: 'error', message: 'Invalid Firebase auth token.' });
            client.close(1008, 'Unauthorized');
            return;
          }

          clearTimeout(authTimeout);
          if (client.uid && client.uid !== uid) {
            userSessions.get(client.uid)?.sockets.delete(client);
          }
          client.uid = uid;
          const session = getOrCreateSession(uid);
          session.sockets.add(client);

          if (msg.permissions) {
            session.permissions = {
              allowMusicControl:
                typeof msg.permissions.allowMusicControl === 'boolean'
                  ? msg.permissions.allowMusicControl
                  : session.permissions.allowMusicControl,
              allowAiChat:
                typeof msg.permissions.allowAiChat === 'boolean'
                  ? msg.permissions.allowAiChat
                  : session.permissions.allowAiChat,
              allowSystemControl:
                typeof msg.permissions.allowSystemControl === 'boolean'
                  ? msg.permissions.allowSystemControl
                  : session.permissions.allowSystemControl,
              speakReplies:
                typeof msg.permissions.speakReplies === 'boolean'
                  ? msg.permissions.speakReplies
                  : session.permissions.speakReplies,
            };
          }

          if (typeof msg.savedPhone === 'string' && !session.linkedPhone) {
            const digits = normalizePhoneDigits(msg.savedPhone);
            if (digits) {
              bindPhoneToUser(uid, digits);
            }
          }

          if (msg.status) {
            session.deviceStatus = {
              ...session.deviceStatus,
              ...msg.status,
              volume:
                typeof msg.status.volume === 'number'
                  ? Math.max(0, Math.min(100, msg.status.volume))
                  : session.deviceStatus.volume,
            };
          }

          safeSendWs(client, {
            type: 'ready',
            isLinked: Boolean(session.linkedPhone),
            linkedPhoneMasked: session.linkedPhone ? maskPhoneNumber(session.linkedPhone) : null,
          });
          return;
        }

        if (!client.uid) {
          safeSendWs(client, { type: 'error', message: 'Authenticate first.' });
          return;
        }

        const session = getOrCreateSession(client.uid);

        if (msg.type === 'deviceStatus' && msg.status) {
          const st = msg.status;
          session.deviceStatus = {
            isPlaying: typeof st.isPlaying === 'boolean' ? st.isPlaying : session.deviceStatus.isPlaying,
            trackTitle:
              st.trackTitle === null
                ? null
                : typeof st.trackTitle === 'string'
                  ? sanitizePlainText(st.trackTitle, 140)
                  : session.deviceStatus.trackTitle,
            trackArtist:
              st.trackArtist === null
                ? null
                : typeof st.trackArtist === 'string'
                  ? sanitizePlainText(st.trackArtist, 100)
                  : session.deviceStatus.trackArtist,
            volume:
              typeof st.volume === 'number' && Number.isFinite(st.volume)
                ? Math.max(0, Math.min(100, Math.round(st.volume)))
                : session.deviceStatus.volume,
            isMuted: typeof st.isMuted === 'boolean' ? st.isMuted : session.deviceStatus.isMuted,
            isStandby: typeof st.isStandby === 'boolean' ? st.isStandby : session.deviceStatus.isStandby,
            mode:
              st.mode === 'auto' || st.mode === 'news' || st.mode === 'banter'
                ? st.mode
                : session.deviceStatus.mode,
            uiLanguage:
              st.uiLanguage === 'en' || st.uiLanguage === 'bn'
                ? st.uiLanguage
                : session.deviceStatus.uiLanguage,
            personality:
              st.personality && ['funny', 'savage', 'caring', 'chill', 'motivational'].includes(st.personality)
                ? st.personality
                : session.deviceStatus.personality,
            mood:
              st.mood === null
                ? null
                : st.mood && ['happy', 'sad', 'bored', 'excited', 'lonely', 'relaxed', 'angry'].includes(st.mood)
                  ? st.mood
                  : session.deviceStatus.mood,
          };
        }
      } catch {
        // Ignore malformed frame
      }
    });
  });

  return wss;
}
