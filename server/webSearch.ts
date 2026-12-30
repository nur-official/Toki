import { XMLParser } from 'fast-xml-parser';
import { ai, isGeminiConfigured, isQuotaOrRateLimitError } from './gemini.ts';
import { isSafePublicHttpUrl, sanitizePlainText } from './security.ts';

export interface WebSearchSource {
  title: string;
  url: string;
  domain: string;
  publishedLabel?: string;
}

export interface WebSearchResult {
  query: string;
  summary: string;
  sources: WebSearchSource[];
  searchedAt: string;
  grounded: boolean;
  engine: 'google_search' | 'google_news_rss';
  note?: string;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
  processEntities: true,
});

function getHostnameLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'web';
  }
}

function normalizeUrlKey(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    const trackingParams = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
    ];
    for (const key of trackingParams) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return rawUrl.trim();
  }
}

/**
 * Extracts verified, safe public HTTP(S) citation links from an Interactions API response.
 * Mirrors the url_citation extraction pattern for Google Search grounding.
 */
export function extractWebCitations(steps: unknown): WebSearchSource[] {
  if (!Array.isArray(steps)) return [];

  const byUrl = new Map<string, WebSearchSource>();

  for (const rawStep of steps) {
    if (!rawStep || typeof rawStep !== 'object') continue;
    const step = rawStep as {
      type?: string;
      content?: Array<{
        type?: string;
        annotations?: Array<{
          type?: string;
          url?: string;
          title?: string;
        }>;
      }>;
    };

    if (step.type !== 'model_output' || !Array.isArray(step.content)) continue;

    for (const block of step.content) {
      if (!block || block.type !== 'text' || !Array.isArray(block.annotations)) continue;
      for (const ann of block.annotations) {
        if (ann?.type !== 'url_citation' || typeof ann.url !== 'string') continue;
        const trimmedUrl = ann.url.trim();
        if (!trimmedUrl || !isSafePublicHttpUrl(trimmedUrl)) continue;

        const key = normalizeUrlKey(trimmedUrl);
        if (byUrl.has(key)) continue;

        const domain = getHostnameLabel(trimmedUrl);
        const cleanTitle = sanitizePlainText(ann.title, 140) || domain;
        byUrl.set(key, {
          title: cleanTitle,
          url: trimmedUrl,
          domain,
        });

        if (byUrl.size >= 8) {
          return Array.from(byUrl.values());
        }
      }
    }
  }

  return Array.from(byUrl.values());
}

/**
 * Cleans Gemini markdown output into crisp, readable plain prose suitable for UI and TTS.
 */
export function cleanSearchSummary(rawText: string): string {
  return sanitizePlainText(
    rawText
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/^#+\s*/gm, '')
      .replace(/^[-•*]\s+/gm, '')
      .replace(/\s+/g, ' '),
    1800
  );
}

function formatPubLabel(pubDateRaw: unknown, language: 'bn' | 'en'): string | undefined {
  if (typeof pubDateRaw !== 'string' || !pubDateRaw.trim()) return undefined;
  const parsed = Date.parse(pubDateRaw);
  if (Number.isNaN(parsed)) return undefined;
  const diffMin = Math.max(0, Math.floor((Date.now() - parsed) / 60_000));
  if (language === 'en') {
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  if (diffMin < 60) return `${diffMin} মি. আগে`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ঘ. আগে`;
  return new Date(parsed).toLocaleDateString('bn-BD', { month: 'short', day: 'numeric' });
}

function textFromNode(node: unknown): string {
  if (typeof node === 'string') return node;
  if (node && typeof node === 'object' && '#text' in node) {
    const val = (node as { '#text'?: unknown })['#text'];
    return typeof val === 'string' ? val : '';
  }
  return '';
}

export function parseGoogleNewsRssItems(xml: string, language: 'bn' | 'en'): WebSearchSource[] {
  const parsed = xmlParser.parse(xml) as {
    rss?: {
      channel?: {
        item?: Array<Record<string, unknown>> | Record<string, unknown>;
      };
    };
  };

  const rawItems = parsed?.rss?.channel?.item;
  const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

  const seen = new Set<string>();
  const results: WebSearchSource[] = [];

  for (const item of items) {
    const link = textFromNode(item.link).trim();
    if (!link || !isSafePublicHttpUrl(link)) continue;
    const key = normalizeUrlKey(link);
    if (seen.has(key)) continue;

    const rawTitle = sanitizePlainText(textFromNode(item.title), 180);
    if (!rawTitle) continue;

    const sourceName = sanitizePlainText(textFromNode(item.source), 80);
    const cleanedTitle = sourceName
      ? rawTitle.replace(new RegExp(`\\s*-\\s*${sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), '').trim()
      : rawTitle;

    seen.add(key);
    results.push({
      title: cleanedTitle || rawTitle,
      url: link,
      domain: sourceName || getHostnameLabel(link),
      publishedLabel: formatPubLabel(textFromNode(item.pubDate), language),
    });

    if (results.length >= 8) break;
  }

  return results;
}

/**
 * Real live web-news search via Google News public RSS search endpoint.
 * Used as an honest, live, zero-key fallback when Gemini search grounding hits quota limits.
 */
async function searchGoogleNewsRss(params: {
  query: string;
  language: 'bn' | 'en';
  reasonNote?: string;
}): Promise<WebSearchResult> {
  const cleanQuery = sanitizePlainText(params.query, 240);
  const encoded = encodeURIComponent(cleanQuery);
  const localeParams =
    params.language === 'bn'
      ? 'hl=bn&gl=BD&ceid=BD:bn'
      : 'hl=en-US&gl=US&ceid=US:en';

  const rssUrl = `https://news.google.com/rss/search?q=${encoded}&${localeParams}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(rssUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'TokiAI-NewsSearch/1.0',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
    });
    if (!res.ok) {
      throw new Error(`Google News RSS HTTP ${res.status}`);
    }
    const xml = await res.text();
    let sources = parseGoogleNewsRssItems(xml, params.language);

    // If a Bangla-locale search yields 0 items (e.g., English brand/topic query), retry in US/en locale
    if (sources.length === 0 && params.language === 'bn') {
      const enRes = await fetch(
        `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`,
        {
          signal: controller.signal,
          headers: {
            'User-Agent': 'TokiAI-NewsSearch/1.0',
            Accept: 'application/rss+xml, application/xml, text/xml',
          },
        }
      );
      if (enRes.ok) {
        sources = parseGoogleNewsRssItems(await enRes.text(), params.language);
      }
    }

    const topHeadlines = sources
      .slice(0, 4)
      .map((s, i) => `${i + 1}. ${s.title} (${s.domain})`)
      .join(' ');

    const summary =
      sources.length === 0
        ? params.language === 'en'
          ? `No live headlines matched "${cleanQuery}". Try a shorter or different keyword.`
          : `"${cleanQuery}" বিষয়ে কোনো তাজা সংবাদ পাওয়া যায়নি। অন্যভাবে লিখে আবার চেষ্টা করো।`
        : params.language === 'en'
          ? `Found ${sources.length} live headlines for "${cleanQuery}": ${topHeadlines}`
          : `"${cleanQuery}" বিষয়ে ${sources.length}টি সাম্প্রতিক খবর পাওয়া গেছে: ${topHeadlines}`;

    return {
      query: cleanQuery,
      summary,
      sources,
      searchedAt: new Date().toISOString(),
      grounded: sources.length > 0,
      engine: 'google_news_rss',
      note: params.reasonNote,
    };
  } finally {
    clearTimeout(timeout);
  }
}

const GEMINI_SEARCH_TIMEOUT_MS = 3_500;
const GEMINI_COOLDOWN_MS = 5 * 60_000;
const SEARCH_CACHE_TTL_MS = 3 * 60_000;
const SEARCH_CACHE_MAX = 40;

let geminiQuotaCooldownUntil = 0;
const webSearchCache = new Map<string, { value: WebSearchResult; expiresAt: number }>();

function getCachedSearch(key: string): WebSearchResult | null {
  const entry = webSearchCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    webSearchCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedSearch(key: string, value: WebSearchResult): void {
  if (webSearchCache.size >= SEARCH_CACHE_MAX) {
    const oldest = webSearchCache.keys().next().value;
    if (oldest) webSearchCache.delete(oldest);
  }
  webSearchCache.set(key, {
    value,
    expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        if (timer) clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function getFallbackNote(language: 'bn' | 'en'): string {
  return language === 'en'
    ? 'Live Google News RSS results (Gemini AI summary temporarily rate-limited).'
    : 'লাইভ Google News RSS ফলাফল (Gemini AI সারাংশ সাময়িকভাবে লিমিটে আছে)।';
}

/**
 * Searches the live web using Gemini's built-in Google Search grounding tool,
 * with a fast in-memory cache and live Google News RSS fallback.
 */
export async function searchWebWithGemini(params: {
  query: string;
  language: 'bn' | 'en';
}): Promise<WebSearchResult> {
  const cleanQuery = sanitizePlainText(params.query, 240);
  const cacheKey = `${params.language}:${cleanQuery.toLowerCase()}`;
  const cached = getCachedSearch(cacheKey);
  if (cached) {
    return cached;
  }

  if (!isGeminiConfigured()) {
    const result = await searchGoogleNewsRss({
      query: cleanQuery,
      language: params.language,
      reasonNote:
        params.language === 'en'
          ? 'Showing live Google News RSS headlines (Gemini API key not configured).'
          : 'লাইভ Google News RSS শিরোনাম দেখানো হচ্ছে (Gemini API key কনফিগার করা নেই)।',
    });
    setCachedSearch(cacheKey, result);
    return result;
  }

  if (Date.now() < geminiQuotaCooldownUntil) {
    const result = await searchGoogleNewsRss({
      query: cleanQuery,
      language: params.language,
      reasonNote: getFallbackNote(params.language),
    });
    setCachedSearch(cacheKey, result);
    return result;
  }

  const langInstruction =
    params.language === 'en'
      ? 'Respond in clear, natural English.'
      : 'Respond in clear, natural conversational Bangla (Bengali script).';

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const systemInstruction = `You are "Toki AI", a helpful web research and latest-news assistant.
Today's date is ${today}.
Rules:
- Use Google Search to find the freshest, most accurate facts and latest news about the user's query.
- ${langInstruction}
- Write a crisp, well-structured summary in 4 to 6 short, natural spoken-friendly sentences.
- Do NOT include markdown formatting, asterisks, bullet symbols, headings, or raw URLs in the response text.
- Cite outlet or organization names naturally when helpful, and never invent dates, scores, prices, or headlines.
- If the web search does not confirm the latest detail, state that honestly.`;

  const runSearch = async (model: 'gemini-helium' | 'gemini-3.5-flash-lite') => {
    return await withTimeout(
      ai.interactions.create({
        model,
        input: `Search the web for the latest news and verified facts about: ${cleanQuery}`,
        system_instruction: systemInstruction,
        tools: [{ type: 'google_search' }],
        generation_config: {
          thinking_level: model === 'gemini-helium' ? 'low' : 'minimal',
        },
        store: false,
      }),
      GEMINI_SEARCH_TIMEOUT_MS,
      'Gemini web search'
    );
  };

  try {
    const interaction = await runSearch('gemini-helium');
    const rawText = interaction.output_text || '';
    const summary = cleanSearchSummary(rawText);
    const sources = extractWebCitations(interaction.steps);

    const result: WebSearchResult = {
      query: cleanQuery,
      summary,
      sources,
      searchedAt: new Date().toISOString(),
      grounded: sources.length > 0,
      engine: 'google_search',
    };
    setCachedSearch(cacheKey, result);
    return result;
  } catch (err) {
    const isTimeout = err instanceof Error && err.message.includes('timed out');
    const isQuota = isQuotaOrRateLimitError(err);
    geminiQuotaCooldownUntil = Date.now() + GEMINI_COOLDOWN_MS;
    console.warn(
      `[WebSearchFallback] gemini-helium failed (${isTimeout ? 'timeout' : isQuota ? '429' : 'error'}); serving live Google News RSS:`,
      err instanceof Error ? err.message : err
    );
    const result = await searchGoogleNewsRss({
      query: cleanQuery,
      language: params.language,
      reasonNote: getFallbackNote(params.language),
    });
    setCachedSearch(cacheKey, result);
    return result;
  }
}
