import { GoogleGenAI } from '@google/genai';

const apiKey = process.env.GEMINI_API_KEY?.trim() || '';

export const isGeminiConfigured = (): boolean => {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
};

export const ai = new GoogleGenAI({
  apiKey: apiKey || 'missing-api-key',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Audio transcription and TTS require v1beta explicitly.
export const audioAi = new GoogleGenAI({
  apiKey: apiKey || 'missing-api-key',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Live API (BidiGenerateContent) requires v1beta explicitly.
export const liveAi = new GoogleGenAI({
  apiKey: apiKey || 'missing-api-key',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface ApiErrorInfo {
  status: number;
  errorCode:
    | 'MISSING_KEY'
    | 'QUOTA_EXCEEDED'
    | 'RATE_LIMITED'
    | 'SERVICE_UNAVAILABLE'
    | 'INVALID_REQUEST';
  message: string;
}

export function classifyGeminiError(err: unknown): ApiErrorInfo {
  if (!isGeminiConfigured()) {
    return {
      status: 503,
      errorCode: 'MISSING_KEY',
      message: 'সার্ভারে GEMINI_API_KEY কনফিগার করা হয়নি। Settings > Secrets থেকে API key সেট করো।',
    };
  }

  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  const statusHint =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;

  if (
    statusHint === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    return {
      status: 429,
      errorCode: 'QUOTA_EXCEEDED',
      message: 'API কোটা বা লিমিট শেষ হয়ে গেছে। কিছুক্ষণ পর আবার চেষ্টা করো অথবা বিলিং-যুক্ত key ব্যবহার করো।',
    };
  }

  if (
    statusHint === 401 ||
    statusHint === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('invalid api key')
  ) {
    return {
      status: 503,
      errorCode: 'MISSING_KEY',
      message: 'সার্ভারের Gemini API key সঠিক নয় বা অনুমতি নেই। Settings > Secrets যাচাই করো।',
    };
  }

  if (statusHint === 400 || lower.includes('invalid_argument')) {
    return {
      status: 400,
      errorCode: 'INVALID_REQUEST',
      message: 'রিকোয়েস্টটি প্রসেস করা যায়নি। আবার বলো বা ভিন্নভাবে চেষ্টা করো।',
    };
  }

  return {
    status: 503,
    errorCode: 'SERVICE_UNAVAILABLE',
    message: 'এই মুহূর্তে AI সার্ভিস পাওয়া যাচ্ছে না। একটু পর আবার চেষ্টা করো।',
  };
}

export function isQuotaOrRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  const statusHint =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    statusHint === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  );
}

export interface TextInteractionRequest {
  input: string;
  system_instruction: string;
  store?: false;
  generation_config?: {
    thinking_level?: 'minimal' | 'low' | 'medium' | 'high';
  };
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
}

/**
 * Calls ai.interactions.create with the preferred model, falling back once to
 * gemini-3.5-flash-lite when the primary model hits a 429 free-tier rate limit.
 */
export async function createInteractionWithQuotaFallback(
  params: TextInteractionRequest,
  options?: {
    preferredModel?: 'gemini-helium' | 'gemini-3.5-flash-lite';
    fallbackModel?: 'gemini-3.5-flash-lite';
  }
): Promise<{ output_text?: string }> {
  const primary = options?.preferredModel ?? 'gemini-helium';
  const fallback = options?.fallbackModel ?? 'gemini-3.5-flash-lite';

  try {
    return await ai.interactions.create({
      ...params,
      model: primary,
      store: false,
    });
  } catch (err) {
    if (primary !== fallback && isQuotaOrRateLimitError(err)) {
      console.warn(
        `[GeminiQuotaFallback] ${primary} hit rate limit; retrying with ${fallback}`
      );
      return await ai.interactions.create({
        ...params,
        model: fallback,
        store: false,
        generation_config: {
          ...(params.generation_config ?? {}),
          thinking_level: 'minimal',
        },
      });
    }
    throw err;
  }
}
