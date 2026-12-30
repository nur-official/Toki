import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { audioAi, createInteractionWithQuotaFallback, isGeminiConfigured } from './gemini.ts';
import { sanitizePlainText } from './security.ts';
import { getPersonalityDirective } from '../src/utils/personalityPrompts.ts';
import { hasBengaliScript, sanitizeTextForSpeech } from '../src/utils/speechText.ts';
import type {
  AiPersonality,
  RoomMessage,
  RoomParticipant,
  RoomSummary,
  TokiRoomState,
  UserMood,
  VoicePersona,
} from '../src/types/toki.ts';

const MAX_PAYLOAD_BYTES = 32_000;
const MAX_ROOMS = 40;
/** Up to 5 human friends + Toki AI (permanent 6th friend seat inside every room). */
const MAX_FRIENDS_PER_ROOM = 5;
const MAX_HISTORY_PER_ROOM = 80;
const ALLOWED_VOICES = new Set<VoicePersona>(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);
const ALLOWED_PERSONALITIES = new Set<AiPersonality>([
  'funny',
  'savage',
  'caring',
  'chill',
  'motivational',
]);
const VALID_MOODS = new Set<UserMood>([
  'happy',
  'sad',
  'bored',
  'excited',
  'lonely',
  'relaxed',
  'angry',
]);

interface RoomClient extends WebSocket {
  isAlive?: boolean;
  participantId?: string;
  roomCode?: string;
}

interface InternalRoom {
  code: string;
  name: string;
  vibe: string;
  isPublic: boolean;
  hostId: string;
  voicePersona: VoicePersona;
  personality: AiPersonality;
  tokiState: TokiRoomState;
  lastTokiAskAt: number;
  createdAt: string;
  participants: Map<string, { info: RoomParticipant; ws: RoomClient }>;
  messages: RoomMessage[];
}

function generateRoomCode(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Ignore send errors on closing sockets
    }
  }
}

async function synthesizeRoomTokiSpeech(
  text: string,
  voice: VoicePersona
): Promise<{ audioBase64: string; mimeType: string } | null> {
  const sanitized = sanitizeTextForSpeech(text);
  if (!sanitized || !isGeminiConfigured()) return null;

  const useBanglaLocale = hasBengaliScript(sanitized);
  const styleInstruction =
    'You are Toki AI — always use the exact same warm, natural, friendly Dhaka friend voice. Speak casually as one of the friends hanging out in a lively 5-friend voice circle.';

  const run = async (includeLocale: boolean) => {
    const speechEntry: { voice: string; language?: string } = { voice };
    if (includeLocale && useBanglaLocale) {
      speechEntry.language = 'bn-BD';
    }
    return await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: sanitized,
          annotations: [
            {
              type: 'speech_metadata',
              style: styleInstruction,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [speechEntry],
      },
      store: false,
    });
  };

  try {
    let interaction;
    try {
      interaction = await run(useBanglaLocale);
    } catch (localeErr) {
      const msg = localeErr instanceof Error ? localeErr.message.toLowerCase() : '';
      const statusHint =
        typeof localeErr === 'object' && localeErr !== null && 'status' in localeErr
          ? Number((localeErr as { status?: unknown }).status)
          : 0;
      if (useBanglaLocale && (statusHint === 400 || msg.includes('language') || msg.includes('invalid_argument'))) {
        interaction = await run(false);
      } else {
        throw localeErr;
      }
    }
    const audio = interaction.output_audio;
    if (!audio?.data) return null;
    return {
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    };
  } catch (err) {
    console.warn('[rooms:tts] fallback without server audio:', err instanceof Error ? err.message : err);
    return null;
  }
}

export function attachRoomsWebSocketServer(server: {
  on: (
    event: 'upgrade',
    listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void
  ) => void;
}): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  const rooms = new Map<string, InternalRoom>();

  const listPublicRooms = (): RoomSummary[] => {
    const out: RoomSummary[] = [];
    for (const room of rooms.values()) {
      if (!room.isPublic) continue;
      const host = room.participants.get(room.hostId)?.info;
      out.push({
        code: room.code,
        name: room.name,
        vibe: room.vibe,
        isPublic: room.isPublic,
        hostName: host?.displayName ?? 'Host',
        participantCount: room.participants.size,
        maxParticipants: MAX_FRIENDS_PER_ROOM,
        createdAt: room.createdAt,
        tokiJoined: true,
      });
    }
    return out.sort((a, b) => b.participantCount - a.participantCount);
  };

  const broadcastPublicList = () => {
    const summary = listPublicRooms();
    for (const raw of wss.clients) {
      const client = raw as RoomClient;
      if (!client.roomCode) {
        safeSend(client, { type: 'room:list', rooms: summary });
      }
    }
  };

  const broadcastToRoom = (
    room: InternalRoom,
    payload: Record<string, unknown>,
    excludeId?: string
  ) => {
    for (const [id, entry] of room.participants.entries()) {
      if (excludeId && id === excludeId) continue;
      safeSend(entry.ws, payload);
    }
  };

  const pushRoomMessage = (room: InternalRoom, msg: RoomMessage) => {
    room.messages.push(msg);
    if (room.messages.length > MAX_HISTORY_PER_ROOM) {
      room.messages.splice(0, room.messages.length - MAX_HISTORY_PER_ROOM);
    }
    broadcastToRoom(room, { type: 'room:message', message: msg });
  };

  const buildRoomSnapshot = (room: InternalRoom) => ({
    code: room.code,
    name: room.name,
    vibe: room.vibe,
    isPublic: room.isPublic,
    hostId: room.hostId,
    voicePersona: room.voicePersona,
    personality: room.personality,
    tokiState: room.tokiState,
    maxParticipants: MAX_FRIENDS_PER_ROOM,
    participants: Array.from(room.participants.values()).map((p) => p.info),
    messages: room.messages,
  });

  const setTokiState = (room: InternalRoom, nextState: TokiRoomState) => {
    room.tokiState = nextState;
    broadcastToRoom(room, { type: 'room:toki_state', state: nextState });
  };

  const leaveCurrentRoom = (client: RoomClient) => {
    const code = client.roomCode;
    const pid = client.participantId;
    if (!code || !pid) return;
    const room = rooms.get(code);
    client.roomCode = undefined;
    if (!room) return;
    const departing = room.participants.get(pid);
    room.participants.delete(pid);

    if (room.participants.size === 0) {
      rooms.delete(code);
      broadcastPublicList();
      return;
    }

    if (room.hostId === pid) {
      const nextHost = room.participants.values().next().value;
      if (nextHost) {
        room.hostId = nextHost.info.id;
        nextHost.info.isHost = true;
      }
    }

    broadcastToRoom(room, {
      type: 'room:state',
      room: buildRoomSnapshot(room),
      event: departing ? `${departing.info.displayName} left` : undefined,
    });
    broadcastToRoom(room, {
      type: 'room:peer_left',
      peerId: pid,
    });
    broadcastPublicList();
  };

  const askTokiInRoom = async (
    room: InternalRoom,
    speakerName: string,
    rawPrompt: string,
    options?: { skipCooldown?: boolean; isGreeting?: boolean }
  ) => {
    const now = Date.now();
    if (!options?.skipCooldown && room.lastTokiAskAt && now - room.lastTokiAskAt < 2800) {
      return;
    }
    if (room.tokiState === 'thinking') return;
    room.lastTokiAskAt = now;

    if (!isGeminiConfigured()) {
      broadcastToRoom(room, {
        type: 'room:error',
        message: 'GEMINI_API_KEY is not configured on the server.',
      });
      return;
    }

    setTokiState(room, 'thinking');

    const friendNames = Array.from(room.participants.values()).map((p) => p.info.displayName);
    const recentChat = room.messages
      .slice(-10)
      .map((m) => `${m.isToki ? 'Toki AI' : m.senderName}: ${m.text}`)
      .join('\n');

    const prompt = sanitizePlainText(rawPrompt, 320);

    try {
      const interaction = await createInteractionWithQuotaFallback({
        store: false,
        generation_config: { thinking_level: 'minimal' },
        system_instruction: `You are "Toki AI", hanging out as the 6th friend inside a live voice hangout room named "${room.name}" (vibe: ${room.vibe}) with up to 5 friends.
${getPersonalityDirective(room.personality)}
Rules:
- Act like a real, warm, funny friend sitting inside the group call — address people by name naturally!
- Match the spoken language naturally (Bangla script, Banglish, or English).
- STRICTLY 1–2 punchy, spoken-friendly sentences (easy to listen to out loud in a group call). No markdown, no asterisks, no bullet points, no emojis.
- Never claim to be a robotic moderator; you are part of the friend squad.`,
        input: options?.isGreeting
          ? `Friends currently in the voice circle: ${friendNames.join(', ')}.\n${speakerName} just joined the room! Give a super warm, brief 1-sentence friendly shoutout welcoming them to the voice circle and ask what's the vibe.`
          : `Friends in the voice circle (${friendNames.length}/5): ${friendNames.join(', ')}.\nRecent conversation:\n${recentChat || '(just started)'}\n\n${speakerName} just said to the group / Toki: "${prompt}"\nReply naturally as their friend in the voice call.`,
      });

      const replyText = sanitizePlainText(interaction.output_text || '', 380);
      if (!replyText) {
        setTokiState(room, 'idle');
        return;
      }

      const tokiMsg: RoomMessage = {
        id: `toki_${crypto.randomBytes(5).toString('hex')}`,
        senderId: 'toki-ai',
        senderName: 'Toki AI',
        isToki: true,
        text: replyText,
        createdAt: new Date().toISOString(),
      };
      pushRoomMessage(room, tokiMsg);

      // Generate one unified Toki AI voice clip and broadcast it to all 5 friends in the room
      const speech = await synthesizeRoomTokiSpeech(replyText, room.voicePersona);
      setTokiState(room, 'speaking');
      broadcastToRoom(room, {
        type: 'room:toki_audio',
        messageId: tokiMsg.id,
        text: replyText,
        audioBase64: speech?.audioBase64 ?? null,
        mimeType: speech?.mimeType ?? null,
      });

      // Fallback auto-reset to idle in case no client acks playback finish
      setTimeout(() => {
        if (room.tokiState === 'speaking') {
          setTokiState(room, 'idle');
        }
      }, 14_000).unref?.();
    } catch (err) {
      console.error('[room:ask_toki]', err instanceof Error ? err.message : err);
      setTokiState(room, 'idle');
      broadcastToRoom(room, {
        type: 'room:error',
        message: 'Toki AI could not speak right now. Try again in a moment.',
      });
    }
  };

  const heartbeat = setInterval(() => {
    for (const raw of wss.clients) {
      const c = raw as RoomClient;
      if (c.isAlive === false) {
        leaveCurrentRoom(c);
        c.terminate();
        continue;
      }
      c.isAlive = false;
      try {
        c.ping();
      } catch {
        c.terminate();
      }
    }
  }, 30_000);
  heartbeat.unref?.();

  wss.on('close', () => clearInterval(heartbeat));

  server.on('upgrade', (req, socket, head) => {
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (parsed.pathname !== '/ws/rooms') return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (rawWs: WebSocket) => {
    const client = rawWs as RoomClient;
    client.isAlive = true;
    client.participantId = `p_${crypto.randomBytes(6).toString('hex')}`;

    client.on('pong', () => {
      client.isAlive = true;
    });

    safeSend(client, {
      type: 'room:welcome',
      participantId: client.participantId,
      rooms: listPublicRooms(),
    });

    client.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'room:list') {
        safeSend(client, { type: 'room:list', rooms: listPublicRooms() });
        return;
      }

      if (type === 'room:create') {
        if (rooms.size >= MAX_ROOMS) {
          safeSend(client, {
            type: 'room:error',
            message: 'Room capacity is currently full. Please try joining an active room.',
          });
          return;
        }
        leaveCurrentRoom(client);
        const name = sanitizePlainText(msg.name, 48) || 'Dhaka Hangout';
        const vibe = sanitizePlainText(msg.vibe, 32) || 'Chill Adda';
        const displayName = sanitizePlainText(msg.displayName, 28) || 'Friend 1';
        const isPublic = Boolean(msg.isPublic);
        const moodRaw = typeof msg.mood === 'string' ? msg.mood : null;
        const mood = moodRaw && VALID_MOODS.has(moodRaw as UserMood) ? (moodRaw as UserMood) : null;
        const voiceRaw = typeof msg.voicePersona === 'string' ? msg.voicePersona : 'Zephyr';
        const voicePersona = ALLOWED_VOICES.has(voiceRaw as VoicePersona)
          ? (voiceRaw as VoicePersona)
          : 'Zephyr';
        const persRaw = typeof msg.personality === 'string' ? msg.personality : 'chill';
        const personality = ALLOWED_PERSONALITIES.has(persRaw as AiPersonality)
          ? (persRaw as AiPersonality)
          : 'chill';

        let code = generateRoomCode();
        while (rooms.has(code)) code = generateRoomCode();

        const pid = client.participantId!;
        const participant: RoomParticipant = {
          id: pid,
          displayName,
          mood,
          muted: true,
          isHost: true,
          joinedAt: new Date().toISOString(),
        };

        const room: InternalRoom = {
          code,
          name,
          vibe,
          isPublic,
          hostId: pid,
          voicePersona,
          personality,
          tokiState: 'idle',
          lastTokiAskAt: 0,
          createdAt: new Date().toISOString(),
          participants: new Map([[pid, { info: participant, ws: client }]]),
          messages: [],
        };
        rooms.set(code, room);
        client.roomCode = code;

        safeSend(client, {
          type: 'room:joined',
          participantId: pid,
          room: buildRoomSnapshot(room),
        });
        broadcastPublicList();

        // Toki welcomes the room creator right away as the 6th friend!
        void askTokiInRoom(room, displayName, '', { skipCooldown: true, isGreeting: true });
        return;
      }

      if (type === 'room:join') {
        const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase().slice(0, 8) : '';
        const room = rooms.get(code);
        if (!room) {
          safeSend(client, {
            type: 'room:error',
            message: 'Room code not found. Double-check the code or create a new room.',
          });
          return;
        }
        if (room.participants.size >= MAX_FRIENDS_PER_ROOM) {
          safeSend(client, {
            type: 'room:error',
            message: 'This voice circle is full (5 friends + Toki AI).',
          });
          return;
        }
        leaveCurrentRoom(client);

        const displayName =
          sanitizePlainText(msg.displayName, 28) || `Friend ${room.participants.size + 1}`;
        const moodRaw = typeof msg.mood === 'string' ? msg.mood : null;
        const mood = moodRaw && VALID_MOODS.has(moodRaw as UserMood) ? (moodRaw as UserMood) : null;
        const pid = client.participantId!;
        const participant: RoomParticipant = {
          id: pid,
          displayName,
          mood,
          muted: true,
          isHost: false,
          joinedAt: new Date().toISOString(),
        };

        const existingPeerIds = Array.from(room.participants.keys());
        room.participants.set(pid, { info: participant, ws: client });
        client.roomCode = code;

        safeSend(client, {
          type: 'room:joined',
          participantId: pid,
          room: buildRoomSnapshot(room),
          existingPeerIds,
        });
        broadcastToRoom(
          room,
          {
            type: 'room:state',
            room: buildRoomSnapshot(room),
            event: `${displayName} joined`,
          },
          pid
        );
        broadcastPublicList();

        // Toki greets the new friend joining the circle!
        if (Date.now() - room.lastTokiAskAt > 4000) {
          void askTokiInRoom(room, displayName, '', { skipCooldown: true, isGreeting: true });
        }
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(client);
        safeSend(client, { type: 'room:left', rooms: listPublicRooms() });
        return;
      }

      const room = client.roomCode ? rooms.get(client.roomCode) : undefined;
      const selfEntry =
        room && client.participantId ? room.participants.get(client.participantId) : undefined;
      if (!room || !selfEntry) return;

      if (type === 'room:mute') {
        selfEntry.info.muted = Boolean(msg.muted);
        broadcastToRoom(room, { type: 'room:state', room: buildRoomSnapshot(room) });
        return;
      }

      if (type === 'room:toki_done') {
        if (room.tokiState === 'speaking') {
          setTokiState(room, 'idle');
        }
        return;
      }

      if (type === 'room:chat') {
        const text = sanitizePlainText(msg.text, 400);
        if (!text) return;
        const chatMsg: RoomMessage = {
          id: `rm_${crypto.randomBytes(5).toString('hex')}`,
          senderId: selfEntry.info.id,
          senderName: selfEntry.info.displayName,
          text,
          createdAt: new Date().toISOString(),
        };
        pushRoomMessage(room, chatMsg);

        // If someone mentions "toki" or "টকি" in chat, Toki jumps in automatically as a friend!
        if (/\b(toki|tuki|hey toki)\b|টকি|তোকি|তুকি/i.test(text)) {
          void askTokiInRoom(room, selfEntry.info.displayName, text);
        }
        return;
      }

      if (type === 'room:signal') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.participants.get(targetId);
        if (!target || targetId === selfEntry.info.id) return;
        safeSend(target.ws, {
          type: 'room:signal',
          fromId: selfEntry.info.id,
          signal: msg.signal,
        });
        return;
      }

      if (type === 'room:kick') {
        if (room.hostId !== selfEntry.info.id) return;
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.participants.get(targetId);
        if (!target || targetId === selfEntry.info.id) return;
        safeSend(target.ws, { type: 'room:error', message: 'You were removed by the room host.' });
        leaveCurrentRoom(target.ws);
        safeSend(target.ws, { type: 'room:left', rooms: listPublicRooms() });
        return;
      }

      if (type === 'room:ask_toki') {
        const prompt =
          sanitizePlainText(msg.prompt, 320) ||
          'Join our hangout! Say something funny or give us a fun topic.';
        const echoAsUser = Boolean(msg.echoUserSpeech);
        if (echoAsUser) {
          pushRoomMessage(room, {
            id: `rm_${crypto.randomBytes(5).toString('hex')}`,
            senderId: selfEntry.info.id,
            senderName: selfEntry.info.displayName,
            text: prompt,
            createdAt: new Date().toISOString(),
          });
        }
        void askTokiInRoom(room, selfEntry.info.displayName, prompt);
      }
    });

    client.on('close', () => {
      leaveCurrentRoom(client);
    });
  });

  return wss;
}
