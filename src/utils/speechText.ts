const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

const BENGALI_ORDINALS = [
  'প্রথম',
  'দ্বিতীয়',
  'তৃতীয়',
  'চতুর্থ',
  'পঞ্চম',
  'ষষ্ঠ',
  'সপ্তম',
  'অষ্টম',
  'নবম',
  'দশম',
] as const;

export function toBengaliNumber(value: number): string {
  return String(Math.max(0, Math.floor(value)))
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0) - 48;
      return code >= 0 && code <= 9 ? BENGALI_DIGITS[code] : ch;
    })
    .join('');
}

export function formatBriefingCounterBn(currentIndex: number, total: number): string {
  if (total <= 0 || currentIndex < 0) return '';
  return `${toBengaliNumber(currentIndex + 1)}/${toBengaliNumber(total)}`;
}

export function hasBengaliScript(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

/**
 * Checks whether a token looks like a raw URL or bare domain link that should not be spoken aloud.
 */
function isUrlLikeText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  return /^(?:https?:\/\/|ftp:\/\/|www\.)\S+$/i.test(trimmed) ||
    /^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*$/i.test(trimmed);
}

/**
 * Cleans headlines, summaries, and conversational replies for natural Bangla TTS playback.
 * Strips URLs, email addresses, HTML tags, and markdown formatting so links are never read aloud.
 */
export function sanitizeTextForSpeech(input: string): string {
  if (typeof input !== 'string' || !input.trim()) return '';

  let text = input
    // Preserve readable label from markdown links [label](url), unless label itself is a URL
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|ftp:\/\/|www\.)[^)]+\)/gi, (_match, label: string) => {
      const cleanLabel = label.trim();
      return isUrlLikeText(cleanLabel) ? ' ' : ` ${cleanLabel} `;
    })
    // Remove HTML tags
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    // Remove explicit URLs and www links (including trailing angle brackets/parentheses)
    .replace(/\(\s*(?:https?:\/\/|ftp:\/\/|www\.)[^\s)]+\s*\)/gi, ' ')
    .replace(/<\s*(?:https?:\/\/|ftp:\/\/|www\.)[^\s>]+\s*>/gi, ' ')
    .replace(/(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"')\]।,]+/gi, ' ')
    // Remove email addresses
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, ' ')
    // Remove bare domain paths like bbc.com/bengali/articles/... or prothomalo.com/bangladesh
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\/[^\s<>"')\]।,]*/gi, ' ')
    // Remove standalone bare URL domains with common TLDs (avoid breaking normal Bangla or abbreviations)
    .replace(/\b(?:[a-z0-9-]+\.)+(?:com|net|org|bd|gov|edu|info|app|io|tv|co|me|news)(?:\.[a-z]{2})?\b/gi, ' ')
    // Remove markdown styling & noisy bullets
    .replace(/[*_`~#]+/g, ' ')
    .replace(/[→←↑↓•▪◦►▶]+/g, ' ')
    .replace(/\|+/g, '। ')
    // Decode common HTML entities
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, ' এবং ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    // Normalize brackets left empty after stripping links
    .replace(/\(\s*[:;,\-–—]*\s*\)/g, ' ')
    .replace(/\[\s*[:;,\-–—]*\s*\]/g, ' ')
    // Normalize repeated Bangla/English punctuation
    .replace(/\s*([।,?!;:])\s*/g, '$1 ')
    .replace(/।(?:\s*।)+/g, '। ')
    .replace(/,(?:\s*,)+/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stray leading/trailing separator punctuation
  text = text.replace(/^[,;:।\-–—\s]+/, '').replace(/\s+$/, '');
  return text;
}

export interface SpeechNewsArticleInput {
  title: string;
  summary?: string;
  sourceName?: string;
}

/**
 * Builds crisp, natural Bangla news narration for one verified headline in sequence.
 * Never includes URLs, ISO timestamps, or raw feed metadata.
 */
export function buildNewsItemSpeechText(
  article: SpeechNewsArticleInput,
  index: number,
  total: number
): string {
  const headline = sanitizeTextForSpeech(article.title);
  const summary = article.summary ? sanitizeTextForSpeech(article.summary) : '';
  const source = article.sourceName ? sanitizeTextForSpeech(article.sourceName) : '';

  const parts: string[] = [];

  if (total > 1) {
    const ordinal = BENGALI_ORDINALS[index];
    parts.push(
      ordinal ? `${ordinal} খবর।` : `খবর ${toBengaliNumber(index + 1)}।`
    );
  }

  if (headline) {
    const endsWithPunct = /[।?!]$/.test(headline);
    parts.push(endsWithPunct ? headline : `${headline}।`);
  }

  // Only include summary if it adds meaningful context beyond repeating the exact headline
  if (summary && summary !== headline) {
    const normalizedHead = headline.replace(/[।?!,.\s]/g, '').toLowerCase();
    const normalizedSum = summary.replace(/[।?!,.\s]/g, '').toLowerCase();
    if (normalizedSum && normalizedSum !== normalizedHead) {
      const endsWithPunct = /[।?!]$/.test(summary);
      parts.push(endsWithPunct ? summary : `${summary}।`);
    }
  }

  if (source) {
    parts.push(`সূত্র: ${source}।`);
  }

  return sanitizeTextForSpeech(parts.join(' ')).slice(0, 1400);
}

/**
 * Estimates natural spoken reading duration (ms) for silent progression when output is muted.
 */
export function estimateReadingDurationMs(text: string, rate = 1.0): number {
  const clean = sanitizeTextForSpeech(text);
  const wordCount = clean ? clean.split(/\s+/).length : 0;
  const safeRate = Math.max(0.75, Math.min(1.35, rate || 1));
  const baseMs = Math.max(2400, (wordCount / 2.3) * 1000);
  return Math.round(Math.min(14000, baseMs / safeRate));
}
