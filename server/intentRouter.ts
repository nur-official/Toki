export type AgentMode = 'auto' | 'news' | 'banter';
export type DetectedIntent = 'news' | 'banter';
export type DetectedLanguage = 'bn' | 'banglish' | 'en';
export type RoutingSource = 'manual' | 'pattern' | 'context' | 'ai';

export interface HistoryTurn {
  role: 'user' | 'assistant';
  text: string;
  intent?: DetectedIntent;
}

export interface RouteDecision {
  intent: DetectedIntent;
  language: DetectedLanguage;
  confidence: 'high' | 'medium' | 'ambiguous';
  source: RoutingSource;
  reason: string;
}

const BENGALI_SCRIPT_REGEX = /[\u0980-\u09FF]/;

const BANGLISH_MARKER_WORDS = new Set([
  'ami',
  'tumi',
  'apni',
  'tui',
  'bhai',
  'vai',
  'apu',
  'kemon',
  'acho',
  'achen',
  'achis',
  'korcho',
  'koro',
  'bolo',
  'bolen',
  'dao',
  'den',
  'ajker',
  'ajke',
  'khobor',
  'shongbad',
  'songbad',
  'mon',
  'kharap',
  'bhalo',
  'valo',
  'lagche',
  'lagse',
  'cholo',
  'kheli',
  'khelbo',
  'mojar',
  'golpo',
  'adda',
  'dhadha',
  'kotha',
  'ekta',
  'kichu',
  'kisu',
  'khub',
  'ekdom',
  'onek',
  'bangladesh',
  'desher',
  'dhaka',
  'ar',
  'aro',
  'tarpor',
  'hasao',
  'ghoom',
  'asena',
  'cha',
  'khabi',
  'khaben',
  'shona',
  'shonao',
  'boro',
  'bore',
  'boreing',
]);

export function detectLanguage(text: string): DetectedLanguage {
  const trimmed = text.trim();
  if (!trimmed) return 'bn';

  if (BENGALI_SCRIPT_REGEX.test(trimmed)) {
    return 'bn';
  }

  const tokens = trimmed
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let hits = 0;
  for (const token of tokens) {
    if (BANGLISH_MARKER_WORDS.has(token)) {
      hits += 1;
    }
  }

  if (hits >= 2 || (tokens.length <= 4 && hits >= 1)) {
    return 'banglish';
  }

  return 'en';
}

const STRONG_NEWS_PATTERNS: RegExp[] = [
  /(আজকের|আজ|সর্বশেষ|তাজা|সাম্প্রতিক|ব্রেকিং|প্রধান).{0,24}(খবর|সংবাদ|নিউজ|শিরোনাম|আপডেট|হেডলাইন)/i,
  /(বাংলাদেশের|দেশের|ঢাকার).{0,24}(খবর|সংবাদ|নিউজ|অবস্থা|আপডেট|শিরোনাম|রাজনীতি|অর্থনীতি)/i,
  /(খবর|সংবাদ|নিউজ|শিরোনাম|হেডলাইন|ব্রেকিং নিউজ)\s*(বলো|বলেন|শোনাও|দাও|দিন|কী|কি|দেখাও|পড়ো|পড়ো)/i,
  /\b(ajker|ajke|latest|breaking|today'?s?|fresh|bangladesh|bd|desher|dhakar?)\b.{0,24}\b(khobor|khobar|shongbad|songbad|news|headline|headlines|update|updates|bulletin)\b/i,
  /\b(khobor|khobar|shongbad|songbad|news|headlines?)\b.{0,18}\b(bolo|bolen|shonao|dao|den|ki|tell|read|brief|summary)\b/i,
  /(রাজনীতির|অর্থনীতির|বাজারের|ক্রিকেটের|খেলার|আবহাওয়ার|আবহাওয়ার|বাজেটের|শেয়ারবাজার|শেয়ারবাজার).{0,18}(খবর|সংবাদ|নিউজ|আপডেট|অবস্থা)/i,
  /(পত্রিকায়|পত্রিকায়|সংবাদপত্রে|বিবিসি|প্রথম আলো|ডেইলি স্টার).{0,20}(কী|কি|খবর|শিরোনাম)/i,
  /(ব্রেকিং|হেডলাইন|নিউজ ব্রিফ|সংবাদ সারসংক্ষেপ)/i,
  /\b(newspaper|bbc bangla|prothom alo|daily star|dhaka tribune|bdnews)\b/i,
];

const STRONG_BANTER_PATTERNS: RegExp[] = [
  /(মন\s*খারাপ|মন\s*ভালো\s*নেই|বোর\s*লাগছে|বোরিং\s*লাগছে|একঘেয়ে|একঘেয়ে|একা\s*লাগছে|ক্লান্ত\s*লাগছে|বিরক্ত\s*লাগছে|ভালো\s*লাগছে\s*না|ভাল্লাগছে\s*না)/i,
  /(গেম\s*খেলি|খেলা\s*খেলি|ধাঁধা\s*ধরো|ধাঁধা\s*বলো|জোক\s*বলো|জোকস|কৌতুক|গল্প\s*বলো|গল্প\s*শোনাও|আড্ডা\s*দিই|আড্ডা\s*দাও|হাসাও|মজার\s*কথা|মজা\s*করো|কুইজ|এই\s*নাকি\s*ওই)/i,
  /(কী\s*করো|কী\s*করছো|কেমন\s*আছো|কেমন\s*আছেন|চা\s*খাবা|চা\s*খাও|ঘুম\s*আসছে\s*না|সময়\s*কাটছে\s*না|সময়\s*কাটছে\s*না)/i,
  /\b(mon\s*kharap|mon\s*bhalo\s*na|mon\s*valo\s*na|bore\s*lagche|bore\s*lagse|bored|boring|ekgheye|eka\s*lagche|vallagche\s*na|bhalo\s*lagche\s*na)\b/i,
  /\b(game\s*kheli|khela\s*kheli|dhadha|riddle|joke\s*bolo|jokes?|koutuk|golpo\s*bolo|golpo\s*shonao|adda|hasao|mojar\s*kotha|quiz|this\s*or\s*that|play\s*a\s*game)\b/i,
  /\b(kemon\s*acho|kemon\s*achen|ki\s*koro|ki\s*korcho|ghoom\s*asena|cha\s*khabi|entertain\s*me|cheer\s*me\s*up)\b/i,
  /(হাই|হ্যালো|নমস্কার|আসসালামু\s*আলাইকুম|সালাম|কেমন|ওহে|বন্ধু|দোস্ত)/i,
  /^(hi|hello|hey|yo|sup|assalamu\s*alaikum|salam)\b/i,
];

const NEWS_FOLLOWUP_PATTERNS: RegExp[] = [
  /^(আরো|আরও|বিস্তারিত|ডিটেইল|তারপর|নেক্সট|পরেরটা|পরের\s*খবর|সূত্র|সোর্স|কোন\s*পত্রিকা|কখন|কোথায়|কোথায়)/i,
  /^(aro|aroo|detail|details|more|next|tarpor|source|link|where|when|porer)\b/i,
];

const BANTER_FOLLOWUP_PATTERNS: RegExp[] = [
  /^(আরো|আরও|আরেকটা|আবার|নেক্সট|তারপর|হাহা|মজা|হুম|হ্যাঁ|না|এক|দুই|তিন|অপশন|উত্তর)/i,
  /^(aro|arekta|another|next|again|haha|lol|hmm|yes|no|option|1|2|3|first|second)\b/i,
];

function getLastIntent(history: HistoryTurn[]): DetectedIntent | null {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].intent === 'news' || history[i].intent === 'banter') {
      return history[i].intent ?? null;
    }
  }
  return null;
}

/**
 * Deterministic, fast first-pass intent router for Bangla and Banglish voice/text turns.
 * Honors manual mode overrides and short follow-up context from the active session.
 */
export function routeIntentDeterministic(params: {
  message: string;
  mode: AgentMode;
  history?: HistoryTurn[];
}): RouteDecision {
  const clean = params.message.trim();
  const language = detectLanguage(clean);
  const history = params.history ?? [];

  if (params.mode === 'news') {
    return {
      intent: 'news',
      language,
      confidence: 'high',
      source: 'manual',
      reason: 'manual_news_override',
    };
  }

  if (params.mode === 'banter') {
    return {
      intent: 'banter',
      language,
      confidence: 'high',
      source: 'manual',
      reason: 'manual_banter_override',
    };
  }

  const newsHit = STRONG_NEWS_PATTERNS.some((re) => re.test(clean));
  const banterHit = STRONG_BANTER_PATTERNS.some((re) => re.test(clean));

  // Explicit news intent wins if clearly requested without competing banter
  if (newsHit && !banterHit) {
    return {
      intent: 'news',
      language,
      confidence: 'high',
      source: 'pattern',
      reason: 'explicit_news_pattern',
    };
  }

  if (banterHit && !newsHit) {
    return {
      intent: 'banter',
      language,
      confidence: 'high',
      source: 'pattern',
      reason: 'explicit_banter_pattern',
    };
  }

  // If both matched (e.g., "মন খারাপ, আজকের খবর বলো না, জোক বলো"), let Gemini disambiguate
  if (newsHit && banterHit) {
    return {
      intent: 'banter',
      language,
      confidence: 'ambiguous',
      source: 'pattern',
      reason: 'mixed_signals',
    };
  }

  // Preserve active session context on short follow-ups
  const lastIntent = getLastIntent(history);
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  if (lastIntent && wordCount <= 5) {
    if (lastIntent === 'news' && NEWS_FOLLOWUP_PATTERNS.some((re) => re.test(clean))) {
      return {
        intent: 'news',
        language,
        confidence: 'medium',
        source: 'context',
        reason: 'session_news_followup',
      };
    }
    if (lastIntent === 'banter' && BANTER_FOLLOWUP_PATTERNS.some((re) => re.test(clean))) {
      return {
        intent: 'banter',
        language,
        confidence: 'medium',
        source: 'context',
        reason: 'session_banter_followup',
      };
    }
  }

  return {
    intent: lastIntent ?? 'banter',
    language,
    confidence: 'ambiguous',
    source: 'pattern',
    reason: 'needs_ai_classification',
  };
}
