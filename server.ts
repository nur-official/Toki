import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { audioAi, classifyGeminiError, isGeminiConfigured } from './server/gemini.ts';
import { handleChatMessage, resolveIntent } from './server/intentAndChat.ts';
import { attachLiveWebSocketServer } from './server/liveBridge.ts';
import { attachRoomsWebSocketServer } from './server/roomsBridge.ts';
import {
  attachWhatsAppWebSocketServer,
  getWhatsAppEnvConfig,
  registerWhatsAppRoutes,
} from './server/whatsappBridge.ts';
import { getBangladeshNewsBrief, getPublicFeedDirectory } from './server/newsService.ts';
import {
  chatRequestSchema,
  compatibilitySchema,
  createRateLimiter,
  dailyBattleSchema,
  dailyCompanionSchema,
  memeGeneratorSchema,
  newsBriefRequestSchema,
  storyTurnSchema,
  transcribeRequestSchema,
  truthOrDareSchema,
  ttsRequestSchema,
  webSearchRequestSchema,
} from './server/security.ts';
import {
  generateCompatibilityReading,
  generateDailyBattleQuestion,
  generateDailyCompanion,
  generateMemeCaption,
  generateStoryTurn,
  generateTruthOrDare,
} from './server/socialAi.ts';
import { searchMusicTracks } from './server/musicService.ts';
import { searchWebWithGemini } from './server/webSearch.ts';
import { hasBengaliScript, sanitizeTextForSpeech } from './src/utils/speechText.ts';

const TTS_CACHE_MAX_ENTRIES = 32;
const TTS_CACHE_TTL_MS = 30 * 60_000;
const ttsCache = new Map<string, { audioBase64: string; mimeType: string; expiresAt: number }>();

function getCachedTts(key: string): { audioBase64: string; mimeType: string } | null {
  const entry = ttsCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    ttsCache.delete(key);
    return null;
  }
  return { audioBase64: entry.audioBase64, mimeType: entry.mimeType };
}

function setCachedTts(key: string, audioBase64: string, mimeType: string): void {
  if (ttsCache.size >= TTS_CACHE_MAX_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) ttsCache.delete(oldestKey);
  }
  ttsCache.set(key, {
    audioBase64,
    mimeType,
    expiresAt: Date.now() + TTS_CACHE_TTL_MS,
  });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        const expressReq = req as express.Request & { rawBody?: Buffer };
        if (expressReq.originalUrl?.startsWith('/api/whatsapp/webhook')) {
          expressReq.rawBody = Buffer.from(buf);
        }
      },
    })
  );

  // Basic security headers (no X-Frame-Options so AI Studio preview iframe works seamlessly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const apiLimiter = createRateLimiter({
    bucketName: 'api-general',
    maxRequests: 60,
    windowMs: 60_000,
  });
  const aiLimiter = createRateLimiter({
    bucketName: 'ai-calls',
    maxRequests: 24,
    windowMs: 60_000,
  });
  const newsRefreshLimiter = createRateLimiter({
    bucketName: 'news-refresh',
    maxRequests: 10,
    windowMs: 60_000,
  });

  app.use('/api', apiLimiter);

  // Health & capability endpoint (never leaks secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      liveSupported: isGeminiConfigured(),
      ttsSupported: isGeminiConfigured(),
      webSearchSupported: isGeminiConfigured(),
      supabaseConfigured: Boolean(
        process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
      ),
      whatsappConfigured: getWhatsAppEnvConfig().metaConfigured,
      serverTime: new Date().toISOString(),
      feeds: getPublicFeedDirectory(),
    });
  });

  // Mode A: Bangladesh RSS News Aggregator
  app.get('/api/news', newsRefreshLimiter, async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const sourcesParam = typeof req.query.sources === 'string' ? req.query.sources : '';
      const enabledSources = sourcesParam
        ? sourcesParam
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 12)
        : undefined;

      const data = await getBangladeshNewsBrief({ enabledSources, forceRefresh });
      if (!forceRefresh) {
        res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      } else {
        res.setHeader('Cache-Control', 'no-store');
      }
      res.json(data);
    } catch (err) {
      console.error('[GET /api/news]', err instanceof Error ? err.message : err);
      res.status(503).json({
        errorCode: 'RSS_UNAVAILABLE',
        message: 'বাংলাদেশের নিউজ ফিড এই মুহূর্তে লোড করা যায়নি। একটু পর আবার চেষ্টা করো।',
      });
    }
  });

  app.post('/api/news/brief', newsRefreshLimiter, async (req, res) => {
    const parsed = newsBriefRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        errorCode: 'INVALID_REQUEST',
        message: 'অনুরোধের তথ্য সঠিক নয়।',
      });
      return;
    }
    try {
      const data = await getBangladeshNewsBrief(parsed.data);
      res.json(data);
    } catch (err) {
      console.error('[POST /api/news/brief]', err instanceof Error ? err.message : err);
      res.status(503).json({
        errorCode: 'RSS_UNAVAILABLE',
        message: 'খবর সংক্ষেপণ তৈরি করা যায়নি। একটু পর আবার চেষ্টা করো।',
      });
    }
  });

  // Grounded Web Search & Topic News (Gemini google_search grounding + live Google News RSS fallback)
  app.post('/api/web-search', aiLimiter, async (req, res) => {
    const parsed = webSearchRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        errorCode: 'INVALID_REQUEST',
        message:
          req.body?.language === 'en'
            ? 'Please enter at least 2 characters to search (max 240).'
            : 'অনুসন্ধানের জন্য অন্তত ২ অক্ষরের একটি বিষয় লেখো (সর্বোচ্চ ২৪০ অক্ষর)।',
      });
      return;
    }

    try {
      const result = await searchWebWithGemini(parsed.data);
      res.json(result);
    } catch (err) {
      console.error('[POST /api/web-search]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({
        errorCode: info.errorCode,
        message:
          parsed.data.language === 'en'
            ? 'Could not browse the web right now. Please try again shortly.'
            : info.message,
      });
    }
  });

  // Music search proxy (iTunes Search API with Deezer fallback; zero API keys needed)
  app.get('/api/music/search', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const q = rawQ.slice(0, 120);
    try {
      const data = await searchMusicTracks(q, 10);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json(data);
    } catch (err) {
      console.error('[GET /api/music/search]', err instanceof Error ? err.message : err);
      res.status(503).json({
        errorCode: 'MUSIC_UNAVAILABLE',
        message: 'Could not search music right now. Please try again.',
        tracks: [],
      });
    }
  });

  // Intent Routing inspection endpoint
  app.post('/api/intent', apiLimiter, async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        errorCode: 'INVALID_REQUEST',
        message: 'সঠিক বার্তা পাঠাও।',
      });
      return;
    }

    try {
      const decision = await resolveIntent({
        message: parsed.data.message,
        mode: parsed.data.mode,
        history: parsed.data.history,
      });
      res.json(decision);
    } catch (err) {
      console.error('[POST /api/intent]', err instanceof Error ? err.message : err);
      res.status(503).json({
        errorCode: 'SERVICE_UNAVAILABLE',
        message: 'ইন্টেন্ট বিশ্লেষণ করা যায়নি।',
      });
    }
  });

  // Intent Routing + Banter / News Conversational Engine
  app.post('/api/chat', aiLimiter, async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        errorCode: 'INVALID_REQUEST',
        message: 'দয়া করে কিছু বলো বা লিখে পাঠাও (সর্বোচ্চ ১২০০ অক্ষর)।',
      });
      return;
    }

    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }

    try {
      const reply = await handleChatMessage({
        message: parsed.data.message,
        mode: parsed.data.mode,
        history: parsed.data.history,
        enabledSources: parsed.data.enabledSources,
        personality: parsed.data.personality,
        mood: parsed.data.mood,
        memories: parsed.data.memories,
      });
      res.json(reply);
    } catch (err) {
      console.error('[POST /api/chat]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  // Server-side Gemini TTS (gemini-3.8-flash-lite-tts on v1beta)
  app.post('/api/tts', aiLimiter, async (req, res) => {
    const parsed = ttsRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        errorCode: 'INVALID_REQUEST',
        message: 'অডিও তৈরির জন্য সঠিক টেক্সট পাওয়া যায়নি।',
      });
      return;
    }

    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }

    const sanitizedText = sanitizeTextForSpeech(parsed.data.text);
    if (!sanitizedText) {
      res.status(400).json({
        errorCode: 'INVALID_REQUEST',
        message: 'লিংক বাদে পড়ার মতো কোনো টেক্সট পাওয়া যায়নি।',
      });
      return;
    }

    const useBanglaLocale = hasBengaliScript(sanitizedText) || parsed.data.style === 'news';
    const cacheKey = crypto
      .createHash('sha256')
      .update(`${parsed.data.voice}|${parsed.data.style}|${useBanglaLocale ? 'bn-BD' : 'auto'}|${sanitizedText}`)
      .digest('hex');

    const cachedAudio = getCachedTts(cacheKey);
    if (cachedAudio) {
      res.json({
        audioBase64: cachedAudio.audioBase64,
        mimeType: cachedAudio.mimeType,
        cached: true,
      });
      return;
    }

    try {
      const styleInstruction =
        parsed.data.style === 'news'
          ? 'You are Toki AI — always use the exact same warm, natural, friendly Dhaka companion voice. Read the news clearly with calm, natural pacing and gentle pauses at sentence endings, still sounding unmistakably like Toki AI.'
          : parsed.data.style === 'banter'
            ? 'You are Toki AI — warm, natural, friendly, playful Dhaka friend speaking casually and expressively.'
            : 'You are Toki AI — clear, natural, warm, friendly conversational voice from Dhaka.';

      const synthesize = async (includeLocale: boolean) => {
        const speechEntry: { voice: string; language?: string } = {
          voice: parsed.data.voice,
        };
        if (includeLocale && useBanglaLocale) {
          speechEntry.language = 'bn-BD';
        }
        return await audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: sanitizedText,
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

      let interaction;
      try {
        interaction = await synthesize(useBanglaLocale);
      } catch (localeErr) {
        const statusHint =
          typeof localeErr === 'object' && localeErr !== null && 'status' in localeErr
            ? Number((localeErr as { status?: unknown }).status)
            : 0;
        const msg = localeErr instanceof Error ? localeErr.message.toLowerCase() : '';
        if (
          useBanglaLocale &&
          (statusHint === 400 || msg.includes('language') || msg.includes('invalid_argument'))
        ) {
          console.warn('[TTSLocaleFallback] Retrying Gemini TTS without explicit language tag');
          interaction = await synthesize(false);
        } else {
          throw localeErr;
        }
      }

      const audio = interaction.output_audio;
      if (!audio?.data) {
        throw new Error('TTS returned empty audio payload');
      }

      const mimeType = audio.mime_type || 'audio/wav';
      setCachedTts(cacheKey, audio.data, mimeType);

      res.json({
        audioBase64: audio.data,
        mimeType,
        cached: false,
      });
    } catch (err) {
      console.error('[POST /api/tts]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  // Fallback audio transcription for browsers without Web Speech API
  app.post('/api/transcribe', aiLimiter, async (req, res) => {
    const parsed = transcribeRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        errorCode: 'INVALID_REQUEST',
        message: 'রেকর্ড করা অডিও ফরম্যাট সমর্থিত নয়।',
      });
      return;
    }

    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: parsed.data.audioBase64,
            mime_type: parsed.data.mimeType.split(';')[0],
          },
          {
            type: 'text',
            text: 'Transcribe this speech accurately. It is spoken in Bangla, Banglish, or English. Preserve Bangla in Bengali script.',
          },
        ],
        store: false,
      });

      res.json({
        transcript: (interaction.output_text || '').trim(),
      });
    } catch (err) {
      console.error('[POST /api/transcribe]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  // AI Companion Daily Briefing
  app.post('/api/companion/daily', aiLimiter, async (req, res) => {
    const parsed = dailyCompanionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'Invalid companion request.' });
      return;
    }
    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }
    try {
      const payload = await generateDailyCompanion(parsed.data);
      res.json(payload);
    } catch (err) {
      console.error('[POST /api/companion/daily]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  // Entertainment & Games AI Endpoints
  app.post('/api/games/truth-or-dare', aiLimiter, async (req, res) => {
    const parsed = truthOrDareSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'Invalid Truth or Dare request.' });
      return;
    }
    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }
    try {
      res.json(await generateTruthOrDare(parsed.data));
    } catch (err) {
      console.error('[POST /api/games/truth-or-dare]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  app.post('/api/games/battle', aiLimiter, async (req, res) => {
    const parsed = dailyBattleSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'Invalid Daily Battle request.' });
      return;
    }
    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }
    try {
      res.json(await generateDailyBattleQuestion(parsed.data));
    } catch (err) {
      console.error('[POST /api/games/battle]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  app.post('/api/games/story', aiLimiter, async (req, res) => {
    const parsed = storyTurnSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'Invalid Story Mode request.' });
      return;
    }
    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }
    try {
      res.json(await generateStoryTurn(parsed.data));
    } catch (err) {
      console.error('[POST /api/games/story]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  app.post('/api/games/meme', aiLimiter, async (req, res) => {
    const parsed = memeGeneratorSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'Please enter a meme topic (2–160 chars).' });
      return;
    }
    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }
    try {
      res.json(await generateMemeCaption(parsed.data));
    } catch (err) {
      console.error('[POST /api/games/meme]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  app.post('/api/games/compatibility', aiLimiter, async (req, res) => {
    const parsed = compatibilitySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ errorCode: 'INVALID_REQUEST', message: 'Please enter both names.' });
      return;
    }
    if (!isGeminiConfigured()) {
      const info = classifyGeminiError(null);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
      return;
    }
    try {
      res.json(await generateCompatibilityReading(parsed.data));
    } catch (err) {
      console.error('[POST /api/games/compatibility]', err instanceof Error ? err.message : err);
      const info = classifyGeminiError(err);
      res.status(info.status).json({ errorCode: info.errorCode, message: info.message });
    }
  });

  registerWhatsAppRoutes(app);

  // Return JSON 404 for unknown API endpoints in both dev and production modes
  app.use('/api', (_req, res) => {
    res.status(404).json({ errorCode: 'NOT_FOUND', message: 'API route not found.' });
  });

  const server = http.createServer(app);
  attachLiveWebSocketServer(server);
  attachRoomsWebSocketServer(server);
  attachWhatsAppWebSocketServer(server);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Toki AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Toki AI server:', err);
  process.exit(1);
});
