import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

const CLEANUP_INTERVAL_MS = 60_000;
setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets.entries()) {
    if (bucket.resetAt <= now) {
      rateBuckets.delete(key);
    }
  }
}, CLEANUP_INTERVAL_MS).unref();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createRateLimiter(options: {
  bucketName: string;
  maxRequests: number;
  windowMs: number;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const key = `${options.bucketName}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);

    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        errorCode: 'RATE_LIMITED',
        message: 'অনেক দ্রুত রিকোয়েস্ট পাঠানো হয়েছে। কয়েক সেকেন্ড পর আবার চেষ্টা করো।',
        retryAfterSec,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^0\./,
  /^\[::1\]$/,
  /^::1$/,
];

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname) return false;
    for (const pattern of BLOCKED_HOST_PATTERNS) {
      if (pattern.test(hostname)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizePlainText(input: unknown, maxLength = 500): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, code: string) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 1_114_112 ? String.fromCodePoint(n) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function isValidExternalArticleUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || !isSafePublicHttpUrl(trimmed)) return null;
  return trimmed;
}

export const aiPersonalitySchema = z.enum(['funny', 'savage', 'caring', 'chill', 'motivational']);
export const userMoodSchema = z.enum(['happy', 'sad', 'bored', 'excited', 'lonely', 'relaxed', 'angry']);
export const uiLangSchema = z.enum(['bn', 'en', 'banglish']);

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1).max(1200),
  mode: z.enum(['auto', 'news', 'banter']).default('auto'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().trim().min(1).max(1200),
        intent: z.enum(['news', 'banter']).optional(),
      })
    )
    .max(20)
    .default([]),
  enabledSources: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  speechRate: z.number().min(0.75).max(1.35).optional(),
  personality: aiPersonalitySchema.optional(),
  mood: userMoodSchema.nullable().optional(),
  memories: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
});

export const ttsRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  voice: z.enum(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']).default('Zephyr'),
  style: z.enum(['news', 'banter', 'neutral']).default('banter'),
});

export const transcribeRequestSchema = z.object({
  audioBase64: z.string().min(16).max(8_000_000),
  mimeType: z
    .string()
    .trim()
    .refine(
      (value) =>
        /^audio\/(webm|wav|mp3|mpeg|mp4|ogg|aac|x-m4a)(;\s*codecs=[\w.,-]+)?$/i.test(value),
      { message: 'Unsupported audio MIME type' }
    ),
});

export const newsBriefRequestSchema = z.object({
  enabledSources: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  forceRefresh: z.boolean().optional(),
});

export const webSearchRequestSchema = z.object({
  query: z.string().trim().min(2).max(240),
  language: z.enum(['bn', 'en']).default('bn'),
});

export const dailyCompanionSchema = z.object({
  language: uiLangSchema.default('bn'),
  personality: aiPersonalitySchema.default('chill'),
  mood: userMoodSchema.nullable().optional(),
  memories: z.array(z.string().trim().min(1).max(200)).max(12).optional(),
});

export const truthOrDareSchema = z.object({
  type: z.enum(['truth', 'dare', 'random']).default('random'),
  difficulty: z.enum(['easy', 'medium', 'bold']).default('medium'),
  category: z.string().trim().min(1).max(40).default('friends'),
  playerName: z.string().trim().max(40).optional(),
  language: uiLangSchema.default('bn'),
  avoid: z.array(z.string().trim().max(180)).max(8).optional(),
});

export const dailyBattleSchema = z.object({
  kind: z.enum(['quiz', 'riddle', 'brain']).default('quiz'),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  language: uiLangSchema.default('bn'),
  avoid: z.array(z.string().trim().max(180)).max(8).optional(),
});

export const storyTurnSchema = z.object({
  genre: z.string().trim().min(1).max(40).default('dhaka-mystery'),
  history: z
    .array(
      z.object({
        scene: z.string().trim().min(1).max(700),
        choice: z.string().trim().max(140).optional(),
      })
    )
    .max(8)
    .default([]),
  userChoice: z.string().trim().max(140).optional(),
  language: uiLangSchema.default('bn'),
});

export const memeGeneratorSchema = z.object({
  topic: z.string().trim().min(2).max(160),
  style: z.enum(['relatable', 'desi', 'roast', 'wholesome']).default('desi'),
  language: uiLangSchema.default('banglish'),
});

export const compatibilitySchema = z.object({
  nameA: z.string().trim().min(1).max(40),
  nameB: z.string().trim().min(1).max(40),
  vibe: z.string().trim().min(1).max(60).default('best-friends'),
  answers: z.array(z.string().trim().max(80)).max(6).default([]),
  language: uiLangSchema.default('bn'),
});


