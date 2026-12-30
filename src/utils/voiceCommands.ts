import type { VoicePersona } from '../types/toki';

export const ALL_VOICE_PERSONAS: VoicePersona[] = [
  'Zephyr',
  'Kore',
  'Puck',
  'Charon',
  'Fenrir',
];

export type VoiceCommandTab = 'voice' | 'transcript' | 'news' | 'web' | 'connect';

export type VoiceCommand =
  | { type: 'voice_random' }
  | { type: 'voice_previous' }
  | { type: 'sleep' }
  | { type: 'web_search'; query: string }
  | { type: 'open_tab'; tab: VoiceCommandTab }
  | { type: 'open_connect_subtab'; subtab: 'home' | 'friends' | 'settings' }
  | { type: 'play_news' }
  | { type: 'refresh_news' }
  | { type: 'news_next' }
  | { type: 'set_mode'; mode: 'auto' | 'news' | 'banter' }
  | { type: 'set_language'; language: 'en' | 'bn' }
  | { type: 'open_settings' }
  | { type: 'close_settings' }
  | { type: 'clear_chat' }
  | { type: 'read_notification' }
  | { type: 'copy_toki_id' }
  | { type: 'send_message'; recipient: string; message?: string }
  | { type: 'play_music'; query: string }
  | { type: 'music_pause' }
  | { type: 'music_resume' }
  | { type: 'music_stop' }
  | { type: 'music_next' }
  | { type: 'music_previous' }
  | { type: 'volume_up' }
  | { type: 'volume_down' }
  | { type: 'volume_set'; level: number }
  | { type: 'mute' }
  | { type: 'unmute' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'stop_audio' };

const VOICE_PREVIOUS_PATTERNS: RegExp[] = [
  /\b(previous|last|old|prior|former)\s+(voice|tone)\b/i,
  /\bgo\s+back\s+(to\s+)?(the\s+)?(previous|last|old)\s*(voice|tone)?\b/i,
  /\b(revert|undo|restore)\s+(the\s+|your\s+|my\s+|her\s+|his\s+)?(voice|tone)\b/i,
  /\b(ager|purono|agekar)\s+(voice|tone|kontho|kotha)\b/i,
  /(আগের|পুরোনো|পুরনো)\s*(ভয়েস|ভয়েস|কণ্ঠ|কণ্ঠস্বর|টোন)/,
];

const VOICE_RANDOM_PATTERNS: RegExp[] = [
  /\b(change|switch|swap|cycle|shuffle|randomize|random)\s+(your\s+|her\s+|his\s+|the\s+|a\s+)?(voice|tone)(\s+tone)?\b/i,
  /\b(different|new|another|random)\s+(voice|tone)\b/i,
  /\b(voice|tone|kontho)\s+(change|bodlao|bodle|paltao|paltaw|onno)\b/i,
  /\b(onno|notun)\s+(voice|tone|kontho)\b/i,
  /(ভয়েস|ভয়েস|কণ্ঠ|কণ্ঠস্বর|টোন)\s*(পরিবর্তন|বদলাও|বদলে|পাল্টাও|চেঞ্জ|অন্য)/,
  /(অন্য|নতুন)\s*(ভয়েস|ভয়েস|কণ্ঠ|কণ্ঠস্বর|টোন)/,
];

const SLEEP_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:sleep|standby)(?:\s+now|\s+mode)?[.!]?$/i,
  /\b(be|turn|go|stay|switch)\s+(yourself\s+)?off(\s+for\s+now)?\b/i,
  /\b(power|shut)\s+(yourself\s+)?(off|down)(\s+for\s+now)?\b/i,
  /\b(go\s+to\s+sleep|sleep\s+mode|sleep\s+now|standby\s+mode|go\s+standby|enter\s+standby|rest\s+for\s+now|off\s+for\s+now|take\s+a\s+nap)\b/i,
  /\b(good\s?bye|bye(\s+bye)?|tata|see\s+ya)\s*,?\s*(toki|toky)\b/i,
  /\b(toki|toky)\s*,?\s*(good\s?bye|bye|sleep|off|standby)\b/i,
  /\b(ekhon\s+)?(bondho|off)\s+(thako|hoye\s+jao|hao|koro|thak)\b/i,
  /\b(ghumao|ghuma|rest\s+nao|tata\s+toki)\b/i,
  /(এখন\s+)?(বন্ধ|অফ)\s*(থাকো|হয়ে যাও|হয়ে যাও|হও|করো|থাক)/,
  /(ঘুমাও|রেস্ট নাও|বিদায়|বিদায়)\s*(টকি|টোকি)?/,
  /(টকি|টোকি)\s*(বিদায়|বিদায়|বাই|ঘুমাও)/,
];

const WAKE_WORD_PATTERNS: RegExp[] = [
  /\b(hey|hi|hello|ok|okay|oi|yo)\s*,?\s*(toki|toky|tokei|tokey|toqi|talkie|tucky)\b/i,
  /(হে|হেই|হাই|হ্যালো|ওকে|এই)\s*,?\s*(টকি|টোকি|টোকী)/,
];

// Web search patterns: accept natural spoken English, Banglish, and Bangla phrasings
const WEB_SEARCH_PATTERNS: RegExp[] = [
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:can\s+you\s+|could\s+you\s+|would\s+you\s+|please\s+|just\s+|tell\s+me\s+)?(?:search(?:\s+the)?\s+(?:web|internet|online|google)(?:\s+(?:for|about|on))?|check(?:\s+the)?\s+(?:web|internet|online|google)(?:\s+(?:for|about|on))?|google|look\s+up|browse(?:\s+the\s+(?:web|internet))?(?:\s+(?:for|about|on))?|find(?:\s+me|\s+out)?(?:\s+the)?(?:\s+latest\s+news|\s+recent\s+news|\s+news|\s+info|\s+information)?(?:\s+(?:on|about|for))?|search(?:\s+(?:for|about|on))?)\s+(.{2,160})$/i,
  /^(?:(?:hey|hi|ok)\s+toki[,.\s]+|toki[,.\s]+)?(?:what\s+is\s+|what's\s+|give\s+me\s+|show\s+me\s+|tell\s+me\s+)?(?:the\s+)?(?:latest|recent|breaking|new)\s+(?:news|updates?|info|information)\s+(?:on|about|for)\s+(.{2,140})$/i,
  /^(?:ইন্টারনেটে|ওয়েবে|ওয়েবে|অনলাইনে|গুগলে)\s+(.{2,140}?)\s+(?:খুঁজো|খুজো|খুঁজে দাও|খুজে দাও|সার্চ করো|সার্চ|দেখো|জানো|বলো)$/i,
  /^(?:ওয়েব\s*সার্চ|ওয়েব\s*সার্চ|সার্চ\s*করো|খুঁজে\s*দাও|খুঁজো)\s+(.{2,140})$/i,
  /^(.{2,140}?)\s+(?:ইন্টারনেটে|ওয়েবে|ওয়েবে|গুগলে)\s+(?:খুঁজো|খুজো|খুঁজে দাও|সার্চ করো)$/i,
  /^(?:(?:ami|amake)\s+)?(.{2,120}?)\s+(?:internet\s+e|google\s+e|web\s+e)\s+(?:search\s+koro|khujo|khuji|dekho)$/i,
  /^(?:internet\s+e|google\s+e|web\s+e)\s+(.{2,120}?)\s+(?:search\s+koro|khujo|dekho)$/i,
];

const SET_ENGLISH_PATTERNS: RegExp[] = [
  /\b(switch|change|set|convert|turn)\s+(the\s+)?(page|app|language|ui)?\s*(to|into)?\s*english\b/i,
  /^(english\s+mode|english\s+please|in\s+english)$/i,
  /(ইংরেজি|ইংলিশ)\s*(মোড|ভাষা|করো|করে দাও|তে যাও|তে করো)/,
];

const SET_BANGLA_PATTERNS: RegExp[] = [
  /\b(switch|change|set|convert|turn)\s+(the\s+)?(page|app|language|ui)?\s*(to|into)?\s*(bangla|bengali)\b/i,
  /^(bangla\s+mode|bengali\s+mode|bangla\s+please|in\s+bangla)$/i,
  /(বাংলা)\s*(মোড|ভাষা|করো|করে দাও|য় যাও|য় করো|য় করো)/,
];

const PLAY_NEWS_PATTERNS: RegExp[] = [
  /\b(read|play|start|tell\s+me)\s+(the\s+|today'?s\s+)?(news\s+briefing|news\s+headlines|latest\s+news|bangladesh\s+news|news)\b/i,
  /(আজকের\s+)?(খবর|নিউজ|ব্রিফিং)\s*(শোনাও|পড়ো|পড়ো|চালু করো|শুরু করো)/,
];

const OPEN_TAB_PATTERNS: Array<{ tab: VoiceCommandTab; patterns: RegExp[] }> = [
  {
    tab: 'connect',
    patterns: [
      /\b(open|show|go\s+to|switch\s+to)\s+(the\s+)?(messages?|voice\s+connect|inbox|friends?|dm)\b/i,
      /^(messages?|voice\s+connect)$/i,
      /(মেসেজ|বার্তা|ভয়েস\s*কানেক্ট)\s*(খোলো|দেখাও|যাও)/,
    ],
  },
  {
    tab: 'web',
    patterns: [
      /\b(open|show|go\s+to|switch\s+to)\s+(the\s+)?(web|web\s+search|browser|internet|search\s+page)\b/i,
      /^(open\s+search|web\s+search)$/i,
      /(ওয়েব|ওয়েব|ইন্টারনেট|সার্চ)\s*(খোলো|দেখাও|যাও|ট্যাব)/,
    ],
  },
  {
    tab: 'news',
    patterns: [
      /\b(open|show|go\s+to|switch\s+to)\s+(the\s+)?(news|headlines|briefing)(\s+tab|\s+page)?\b/i,
      /(খবর|নিউজ)\s*(খোলো|দেখাও|যাও|ট্যাব)/,
    ],
  },
  {
    tab: 'transcript',
    patterns: [
      /\b(open|show|go\s+to|switch\s+to)\s+(the\s+)?(chat|transcript|conversation|history)\b/i,
      /(চ্যাট|ট্রান্সক্রিপ্ট|কথোপকথন)\s*(খোলো|দেখাও|যাও)/,
    ],
  },
  {
    tab: 'voice',
    patterns: [
      /\b(go\s+home|back\s+to\s+voice|back\s+to\s+toki|open\s+studio|open\s+home|voice\s+studio)\b/i,
      /(হোম|স্টুডিও|মূল পাতা)\s*(যাও|খোলো|ফিরে যাও)/,
    ],
  },
];

const UNMUTE_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:unmute|turn\s+on\s+(?:sound|audio|volume)|sound\s+on|audio\s+on)$/i,
  /(আনমিউট|সাউন্ড\s*চালু|আওয়াজ\s*চালু|শব্দ\s*চালু)/,
];

const MUTE_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:mute|mute\s+audio|turn\s+off\s+(?:sound|audio|volume)|sound\s+off|audio\s+off|silence)$/i,
  /(মিউট\s*করো|মিউট|সাউন্ড\s*বন্ধ|আওয়াজ\s*বন্ধ|শব্দ\s*বন্ধ)/,
];

const RESUME_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:resume|continue|keep\s+reading|play\s+again)$/i,
  /(চালিয়ে\s*যাও|চালিয়ে\s*যাও|আবার\s*শুরু|রিজিউম)/,
];

const PAUSE_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:pause|hold\s+on|wait\s+a\s+second|pause\s+news)$/i,
  /(বিরতি\s*দাও|বিরতি|পজ\s*করো|পজ|একটু\s*থামো)/,
];

const STOP_AUDIO_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:stop|stop\s+talking|stop\s+speaking|stop\s+audio|stop\s+reading|be\s+quiet|shut\s+up)$/i,
  /(কথা\s*থামাও|অডিও\s*থামাও|পড়া\s*থামাও|পড়া\s*থামাও|থামো|চুপ\s*করো)/,
];

const CANCEL_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:cancel|never\s*mind|forget\s+it|abort|don'?t\s+send|stop|no\s+thanks|skip)$/i,
  /^(?:বাদ\s*দাও|থাক|বাতিল|পাঠিও\s*না|পাঠাবে\s*না|না\s*থাক)$/i,
];

// Volume / sound control patterns
const VOLUME_SET_PATTERNS: RegExp[] = [
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:please\s+)?(?:set\s+(?:the\s+)?)?(?:volume|sound|audio)(?:\s+level)?(?:\s+(?:to|at))?\s+(\d{1,3})\s*(?:%|percent)?$/i,
  /^(?:ভলিউম|সাউন্ড|আওয়াজ|আওয়াজ)\s*(\d{1,3}|[\u09E6-\u09EF]{1,3})\s*(?:%|পার্সেন্ট|শতাংশ)?\s*(?:করো|করে দাও|সেট করো|রাখো)?$/,
  /^(?:volume|sound)\s+(\d{1,3})\s*(?:%|percent)?\s*(?:koro|kore\s+dao|rakho|set\s+koro)?$/i,
];

const VOLUME_UP_PATTERNS: RegExp[] = [
  /\b(volume\s+up|turn\s+(?:it|the\s+volume|the\s+sound|volume|sound)\s+up|increase\s+(?:the\s+)?(?:volume|sound|audio)|raise\s+(?:the\s+)?(?:volume|sound)|louder|sound\s+up|bit\s+louder|make\s+it\s+louder|boost\s+(?:the\s+)?(?:volume|sound))\b/i,
  /\b(volume|sound|awaj|aawaj)\s+(barao|bara|beshi\s+koro|up\s+koro)\b/i,
  /(ভলিউম|সাউন্ড|আওয়াজ|আওয়াজ|শব্দ)\s*(বাড়াও|বাড়াও|বাড়িয়ে দাও|বাড়িয়ে দাও|বেশি করো|আপ করো)/,
  /^(?:একটু\s+)?(?:জোরে|জোরে বলো|আওয়াজ বাড়াও)$/,
];

const VOLUME_DOWN_PATTERNS: RegExp[] = [
  /\b(volume\s+down|turn\s+(?:it|the\s+volume|the\s+sound|volume|sound)\s+down|decrease\s+(?:the\s+)?(?:volume|sound|audio)|lower\s+(?:the\s+)?(?:volume|sound|audio)|quieter|softer|sound\s+down|bit\s+quieter|make\s+it\s+quieter|reduce\s+(?:the\s+)?(?:volume|sound))\b/i,
  /\b(volume|sound|awaj|aawaj)\s+(komao|koma|kom\s+koro|down\s+koro)\b/i,
  /(ভলিউম|সাউন্ড|আওয়াজ|আওয়াজ|শব্দ)\s*(কমাও|কমিয়ে দাও|কমিয়ে দাও|কম করো|ডাউন করো|আস্তে করো)/,
  /^(?:একটু\s+)?(?:আস্তে|আস্তে বলো|আওয়াজ কমাও)$/,
];

// Music playback & transport patterns
const MUSIC_STOP_PATTERNS: RegExp[] = [
  /\b(stop|close|end|turn\s+off|shut\s+off)\s+(?:the\s+)?(music|song|track|player|audio\s+player)\b/i,
  /\b(music|gaan|gan|song)\s+(bandh|bondho|off|stop)\s*(koro|kore\s+dao)?\b/i,
  /(গান|মিউজিক|সঙ্গীত|প্লেয়ার|প্লেয়ার)\s*(বন্ধ করো|বন্ধ|অফ করো|অফ|স্টপ করো|কেটে দাও)/,
];

const MUSIC_PAUSE_PATTERNS: RegExp[] = [
  /\b(pause|hold)\s+(?:the\s+)?(music|song|track|audio)\b/i,
  /\b(music|gaan|gan|song)\s+pause\s*(koro)?\b/i,
  /(গান|মিউজিক)\s*(পজ করো|পজ|একটু থামাও|থামাও)/,
];

const MUSIC_RESUME_PATTERNS: RegExp[] = [
  /\b(resume|continue|unpause|restart)\s+(?:the\s+)?(music|song|track)\b/i,
  /\b(music|gaan|gan|song)\s+(resume|continue|abar\s+chalao|chalu\s+koro)\b/i,
  /(গান|মিউজিক)\s*(আবার চালাও|আবার চালু করো|রিজিউম করো|চালিয়ে যাও|চালিয়ে যাও)/,
];

const MUSIC_NEXT_PATTERNS: RegExp[] = [
  /\b(next|skip)\s+(?:the\s+)?(song|track|music)\b/i,
  /\b(porer|next)\s+(gaan|gan|song|music)\b/i,
  /(পরের|নেক্সট)\s*(গান|মিউজিক|ট্র্যাক)/,
];

const MUSIC_PREVIOUS_PATTERNS: RegExp[] = [
  /\b(previous|last|prev|go\s+back)\s+(?:the\s+)?(song|track|music)\b/i,
  /\b(ager|previous)\s+(gaan|gan|song|music)\b/i,
  /(আগের|পূর্বের)\s*(গান|মিউজিক|ট্র্যাক)/,
];

const PLAY_MUSIC_WITH_QUERY_PATTERNS: RegExp[] = [
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:can\s+you\s+|could\s+you\s+|please\s+)?(?:play|put\s+on|start\s+playing|listen\s+to)\s+(?:me\s+)?(?:the\s+song\s+|a\s+song\s+(?:called|by|named)\s+|music\s+(?:called|by|for)\s+|song\s+|track\s+)?(.{2,100})$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:ekta\s+|akta\s+)?(.{2,80}?)\s+(?:gaan|gan|song|music)\s+(?:bajao|chalao|play\s+koro|shonao|chalu\s+koro)$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:play|chalao|bajao)\s+(?:gaan|gan)\s+(.{2,80})$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:একটা\s+)?(.{2,80}?)\s*(?:গান|মিউজিক)\s*(?:বাজাও|চালাও|শোনাও|চালু করো|প্লে করো)$/,
  /^(?:গান|মিউজিক)\s*(?:বাজাও|চালাও|শোনাও|প্লে করো)\s+(.{2,80})$/,
];

const PLAY_MUSIC_GENERIC_PATTERNS: RegExp[] = [
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:please\s+)?(?:play|start)\s+(?:some\s+|a\s+|any\s+)?(?:music|song|songs|tune|tunes|beats|audio)$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:ekta\s+)?(?:gaan|gan|music)\s+(?:bajao|chalao|shonao|play\s+koro|dao)$/i,
  /(?:একটা\s+)?(?:গান|মিউজিক)\s*(?:বাজাও|চালাও|শোনাও|চালু করো|প্লে করো|দাও)/,
];

// Additional full-app voice control patterns
const OPEN_SETTINGS_PATTERNS: RegExp[] = [
  /\b(open|show|go\s+to)\s+(?:the\s+|app\s+)?(settings?|preferences?|options?)\b/i,
  /(সেটিংস|সেটিং)\s*(খোলো|দেখাও|ওপেন করো|যাও)/,
];

const CLOSE_SETTINGS_PATTERNS: RegExp[] = [
  /\b(close|hide|exit)\s+(?:the\s+)?(settings?|preferences?|drawer)\b/i,
  /(সেটিংস|সেটিং)\s*(বন্ধ করো|কেটে দাও|ক্লোজ করো)/,
];

const REFRESH_NEWS_PATTERNS: RegExp[] = [
  /\b(refresh|reload|update|fetch\s+new)\s+(?:the\s+)?(news|headlines|feed)\b/i,
  /(খবর|নিউজ|হেডলাইন)\s*(রিফ্রেশ|আপডেট|রিলোড)\s*(করো)?/,
];

const NEWS_NEXT_PATTERNS: RegExp[] = [
  /\b(next|skip)\s+(?:the\s+)?(news|headline|story|article)\b/i,
  /\b(porer|next)\s+(khobor|news)\b/i,
  /(পরের|নেক্সট)\s*(খবর|নিউজ|সংবাদ)/,
];

const CLEAR_CHAT_PATTERNS: RegExp[] = [
  /\b(clear|delete|reset|wipe|clean)\s+(?:the\s+|my\s+)?(chat|transcript|conversation|messages?\s+history|history)\b/i,
  /(চ্যাট|কথোপকথন|ট্রান্সক্রিপ্ট)\s*(মুছে ফেলো|ক্লিয়ার করো|ক্লিয়ার করো|ডিলিট করো|রিসেট করো)/,
];

const READ_NOTIFICATION_PATTERNS: RegExp[] = [
  /\b(read|open|play)\s+(?:the\s+|my\s+)?(latest|last|new|incoming|unread)\s+(message|msg|notification|chat)\b/i,
  /\b(read\s+(?:the\s+)?message|check\s+(?:my\s+)?messages?|open\s+(?:the\s+)?notification)\b/i,
  /(নতুন|শেষের|সর্বশেষ)\s*(মেসেজ|বার্তা|নোটিফিকেশন)\s*(পড়ো|পড়ো|শোনাও|খোলো|দেখাও)/,
  /(মেসেজ|নোটিফিকেশন)\s*(পড়ে শোনাও|পড়ে শোনাও|খোলো)/,
];

const COPY_ID_PATTERNS: RegExp[] = [
  /\b(copy)\s+(?:my\s+)?(?:toki\s+)?(?:id|code|invite\s+code)\b/i,
  /(আমার\s+)?(?:টকি\s+)?(আইডি|কোড)\s*(কপি করো|কপি)/,
];

const MODE_NEWS_PATTERNS: RegExp[] = [
  /\b(switch|change|set|go)\s+(?:to\s+)?news\s+mode\b/i,
  /^news\s+mode$/i,
  /(নিউজ|খবর)\s*মোড/,
];

const MODE_BANTER_PATTERNS: RegExp[] = [
  /\b(switch|change|set|go)\s+(?:to\s+)?(banter|chat|fun|buddy|casual)\s+mode\b/i,
  /^(banter|chat|fun)\s+mode$/i,
  /(আড্ডা|ফান|মজা|চ্যাট)\s*মোড/,
];

const MODE_AUTO_PATTERNS: RegExp[] = [
  /\b(switch|change|set|go)\s+(?:to\s+)?auto\s+mode\b/i,
  /^auto\s+mode$/i,
  /অটো\s*মোড/,
];

const CONNECT_FRIENDS_SUBTAB_PATTERNS: RegExp[] = [
  /\b(open|show|go\s+to)\s+(?:connect\s+)?(add\s+friends?|friend\s+requests?|friends?\s+tab|friends?\s+list)\b/i,
  /\badd\s+(?:a\s+)?friend\b/i,
  /(বন্ধু\s*যোগ|ফ্রেন্ড\s*রিকোয়েস্ট|ফ্রেন্ড\s*লিস্ট)/,
];

const CONNECT_SETTINGS_SUBTAB_PATTERNS: RegExp[] = [
  /\b(open|show|go\s+to)\s+connect\s+settings?\b/i,
  /কানেক্ট\s*সেটিংস/,
];

const RESERVED_RECIPIENTS = new Set([
  'me',
  'us',
  'him',
  'her',
  'them',
  'you',
  'toki',
  'toky',
  'someone',
  'somebody',
  'anyone',
  'friend',
  'a',
  'an',
  'the',
  'my',
  'joke',
  'news',
  'story',
  'about',
  'what',
  'how',
  'why',
  'who',
  'something',
  'it',
  'this',
  'that',
]);

// Send message patterns (one-shot with message body, then two-step recipient-only)
const SEND_MESSAGE_WITH_BODY_PATTERNS: RegExp[] = [
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:can\s+you\s+|could\s+you\s+|please\s+)?(?:send\s+(?:a\s+)?(?:message|msg|chat|text)\s+to|message|text|dm)\s+([a-zA-Z0-9\u0980-\u09FF][\w\u0980-\u09FF\s.-]{0,36}?)\s+(?:saying|that|with(?:\s+the)?\s+message|:|,)\s+(.{1,400})$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:can\s+you\s+|could\s+you\s+|please\s+)?send\s+([a-zA-Z0-9\u0980-\u09FF][\w\u0980-\u09FF.-]{1,28})\s+(?:a\s+)?(?:message|msg|text)\s+(?:saying|that|:|,)\s+(.{1,400})$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:can\s+you\s+|could\s+you\s+|please\s+)?tell\s+([a-zA-Z\u0980-\u09FF][\w\u0980-\u09FF.-]{1,28})\s+(?:that\s+)?(.{2,400})$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:ami\s+|আমি\s+)?([a-zA-Z\u0980-\u09FF][\w\u0980-\u09FF\s.-]{0,28}?)\s*(?:কে|ke)\s+(?:একটা\s+|ekta\s+)?(?:মেসেজ|বার্তা|message|msg)\s+(?:পাঠাও|পাঠিয়ে দাও|পাঠিয়ে দাও|দাও|pathao|dao)\s+(?:যে|je|jei|:)?\s*(.{1,400})$/i,
];

const SEND_MESSAGE_RECIPIENT_ONLY_PATTERNS: RegExp[] = [
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:can\s+you\s+|could\s+you\s+|please\s+|i\s+want\s+to\s+|i\s+wanna\s+)?(?:send\s+(?:a\s+)?(?:message|msg|chat|text)\s+to|message\s+to|text\s+to|send\s+(?:to)?)\s+(.{1,40})$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:message|msg)\s+(?:send|pathao)\s+(?:koro\s+)?(.{1,36}?)\s*(?:কে|ke)?$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:can\s+you\s+|could\s+you\s+|please\s+)?send\s+([a-zA-Z0-9\u0980-\u09FF][\w\u0980-\u09FF.-]{1,28})\s+(?:a\s+)?(?:message|msg|chat|text)$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:message|text|dm)\s+([a-zA-Z\u0980-\u09FF][\w\u0980-\u09FF\s.-]{0,36})$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:ami\s+|আমি\s+)?(.{1,36}?)\s*(?:কে|ke)\s+(?:একটা\s+|ekta\s+)?(?:মেসেজ|বার্তা|message|msg|chat)\s+(?:পাঠাও|পাঠাতে চাই|পাঠাবো|পাঠাব|দাও|করো|করতে চাই|pathao|pathabo|pathate chai|koro|korte chai|dao|send koro)$/i,
  /^(?:(?:hey|hi|ok|okay)\s+toki[,.\s]+|toki[,.\s]+)?(?:send\s+(?:a\s+)?(?:message|msg|chat|text)|মেসেজ\s*পাঠাও)\s+(?:to\s+)?(.{1,40})$/i,
];

function cleanRecipientName(raw: string): string {
  return raw
    .replace(/[.!?।,]+$/g, '')
    .replace(/^(?:to|my\s+friend|friend)\s+/i, '')
    .replace(/\s+(?:please|on\s+toki|on\s+connect|right\s+now|now)$/i, '')
    .trim();
}

function isValidSpokenRecipient(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.length < 2 || lower.length > 40) return false;
  if (RESERVED_RECIPIENTS.has(lower)) return false;
  const firstWord = lower.split(/\s+/)[0] || '';
  if (RESERVED_RECIPIENTS.has(firstWord)) return false;
  return true;
}

function cleanQueryText(raw: string): string {
  return raw
    .replace(/[.!?।]+$/g, '')
    .replace(/\s+(?:please|for\s+me|online|on\s+(?:the\s+)?(?:web|internet|google)|toki)$/i, '')
    .replace(/^(for|about|on|me)\s+/i, '')
    .trim();
}

/**
 * Parses direct hands-free voice or typed commands across Toki AI:
 * web search, tab navigation, news playback, language toggle, audio controls,
 * voice tone switching, and standby sleep mode.
 * Returns null for ordinary conversation utterances so normal chat/news stays untouched.
 */
function parseDigitNumber(raw: string): number {
  const bengaliDigits = '০১২৩৪৫৬৭৮৯';
  const normalized = raw.replace(/[\u09E6-\u09EF]/g, (ch) =>
    String(bengaliDigits.indexOf(ch))
  );
  const num = Number.parseInt(normalized, 10);
  if (!Number.isFinite(num)) return -1;
  return Math.max(0, Math.min(100, num));
}

function cleanMusicQuery(raw: string): string {
  return raw
    .replace(/[.!?।,]+$/g, '')
    .replace(/\s+(?:please|for\s+me|right\s+now|now|on\s+toki|toki)$/i, '')
    .replace(/^(?:the\s+|a\s+|some\s+|any\s+)/i, '')
    .trim();
}

export function parseVoiceCommand(rawText: string): VoiceCommand | null {
  const text = rawText.trim();
  if (!text || text.length > 180) return null;

  // 1. Voice persona switching ("previous" checked BEFORE "random")
  if (VOICE_PREVIOUS_PATTERNS.some((re) => re.test(text))) {
    return { type: 'voice_previous' };
  }
  if (VOICE_RANDOM_PATTERNS.some((re) => re.test(text))) {
    return { type: 'voice_random' };
  }

  // 2. Sleep / standby
  if (SLEEP_PATTERNS.some((re) => re.test(text))) {
    return { type: 'sleep' };
  }

  // 3. Language & mode switching
  if (SET_ENGLISH_PATTERNS.some((re) => re.test(text))) {
    return { type: 'set_language', language: 'en' };
  }
  if (SET_BANGLA_PATTERNS.some((re) => re.test(text))) {
    return { type: 'set_language', language: 'bn' };
  }
  if (MODE_NEWS_PATTERNS.some((re) => re.test(text))) {
    return { type: 'set_mode', mode: 'news' };
  }
  if (MODE_BANTER_PATTERNS.some((re) => re.test(text))) {
    return { type: 'set_mode', mode: 'banter' };
  }
  if (MODE_AUTO_PATTERNS.some((re) => re.test(text))) {
    return { type: 'set_mode', mode: 'auto' };
  }

  // 4. Sound & volume controls (checked before general audio stop/pause)
  for (const re of VOLUME_SET_PATTERNS) {
    const match = text.match(re);
    if (match && match[1]) {
      const level = parseDigitNumber(match[1]);
      if (level >= 0 && level <= 100) {
        return { type: 'volume_set', level };
      }
    }
  }
  if (VOLUME_UP_PATTERNS.some((re) => re.test(text))) {
    return { type: 'volume_up' };
  }
  if (VOLUME_DOWN_PATTERNS.some((re) => re.test(text))) {
    return { type: 'volume_down' };
  }

  // 5. Music transport controls (before generic pause/resume/stop)
  if (MUSIC_STOP_PATTERNS.some((re) => re.test(text))) {
    return { type: 'music_stop' };
  }
  if (MUSIC_PAUSE_PATTERNS.some((re) => re.test(text))) {
    return { type: 'music_pause' };
  }
  if (MUSIC_RESUME_PATTERNS.some((re) => re.test(text))) {
    return { type: 'music_resume' };
  }
  if (MUSIC_NEXT_PATTERNS.some((re) => re.test(text))) {
    return { type: 'music_next' };
  }
  if (MUSIC_PREVIOUS_PATTERNS.some((re) => re.test(text))) {
    return { type: 'music_previous' };
  }

  // 6. Send message to a connected friend (checked before web search & open tab)
  for (const re of SEND_MESSAGE_WITH_BODY_PATTERNS) {
    const match = text.match(re);
    if (match && match[1] && match[2]) {
      const recipient = cleanRecipientName(match[1]);
      const message = match[2].replace(/[.!?।]+$/g, '').trim();
      if (isValidSpokenRecipient(recipient) && message.length >= 1) {
        return { type: 'send_message', recipient, message };
      }
    }
  }
  for (const re of SEND_MESSAGE_RECIPIENT_ONLY_PATTERNS) {
    const match = text.match(re);
    if (match && match[1]) {
      const recipient = cleanRecipientName(match[1]);
      if (isValidSpokenRecipient(recipient)) {
        return { type: 'send_message', recipient };
      }
    }
  }

  // 7. Read incoming notification / copy ID / settings / chat clear / news controls
  if (READ_NOTIFICATION_PATTERNS.some((re) => re.test(text))) {
    return { type: 'read_notification' };
  }
  if (COPY_ID_PATTERNS.some((re) => re.test(text))) {
    return { type: 'copy_toki_id' };
  }
  if (CONNECT_SETTINGS_SUBTAB_PATTERNS.some((re) => re.test(text))) {
    return { type: 'open_connect_subtab', subtab: 'settings' };
  }
  if (CONNECT_FRIENDS_SUBTAB_PATTERNS.some((re) => re.test(text))) {
    return { type: 'open_connect_subtab', subtab: 'friends' };
  }
  if (CLOSE_SETTINGS_PATTERNS.some((re) => re.test(text))) {
    return { type: 'close_settings' };
  }
  if (OPEN_SETTINGS_PATTERNS.some((re) => re.test(text))) {
    return { type: 'open_settings' };
  }
  if (CLEAR_CHAT_PATTERNS.some((re) => re.test(text))) {
    return { type: 'clear_chat' };
  }
  if (REFRESH_NEWS_PATTERNS.some((re) => re.test(text))) {
    return { type: 'refresh_news' };
  }
  if (NEWS_NEXT_PATTERNS.some((re) => re.test(text))) {
    return { type: 'news_next' };
  }

  // 8. Web search with query extraction (checked before generic "open web")
  for (const re of WEB_SEARCH_PATTERNS) {
    const match = text.match(re);
    if (match && match[1]) {
      const cleaned = cleanQueryText(match[1]);
      if (cleaned.length >= 2) {
        return { type: 'web_search', query: cleaned };
      }
    }
  }

  // 9. Start news briefing directly by voice (BEFORE play_music so "play the news" stays news!)
  if (PLAY_NEWS_PATTERNS.some((re) => re.test(text))) {
    return { type: 'play_news' };
  }

  // 10. Play music / song by voice (checked before generic "play again" resume!)
  if (PLAY_MUSIC_GENERIC_PATTERNS.some((re) => re.test(text))) {
    return { type: 'play_music', query: 'music' };
  }
  for (const re of PLAY_MUSIC_WITH_QUERY_PATTERNS) {
    const match = text.match(re);
    if (match && match[1]) {
      const q = cleanMusicQuery(match[1]);
      const lower = q.toLowerCase();
      if (
        q.length >= 2 &&
        !/^(again|news|the news|today'?s news|briefing|headlines|a game|game|joke|a joke|riddle)$/.test(lower)
      ) {
        return { type: 'play_music', query: q };
      }
    }
  }

  // 11. General audio controls ("unmute" checked BEFORE "mute")
  if (UNMUTE_PATTERNS.some((re) => re.test(text))) {
    return { type: 'unmute' };
  }
  if (MUTE_PATTERNS.some((re) => re.test(text))) {
    return { type: 'mute' };
  }
  if (RESUME_PATTERNS.some((re) => re.test(text))) {
    return { type: 'resume' };
  }
  if (PAUSE_PATTERNS.some((re) => re.test(text))) {
    return { type: 'pause' };
  }
  if (STOP_AUDIO_PATTERNS.some((re) => re.test(text))) {
    return { type: 'stop_audio' };
  }

  // 12. View / tab navigation
  for (const entry of OPEN_TAB_PATTERNS) {
    if (entry.patterns.some((re) => re.test(text))) {
      return { type: 'open_tab', tab: entry.tab };
    }
  }

  return null;
}

/**
 * Checks whether an utterance cancels a pending two-step action (like composing a message).
 */
export function isCancelPhrase(rawText: string): boolean {
  const text = rawText.trim().replace(/[.!?।]+$/g, '');
  if (!text) return false;
  return CANCEL_PATTERNS.some((re) => re.test(text));
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

/**
 * Matches a spoken recipient name against the user's connected friends list.
 */
export function findMatchingFriend<T extends { displayName: string; tokiId: string }>(
  spokenName: string,
  friends: T[]
): T | null {
  const q = spokenName.trim().toLowerCase();
  if (!q || friends.length === 0) return null;

  // 1. Exact full name or Toki ID match
  const exact = friends.find(
    (f) => f.displayName.trim().toLowerCase() === q || f.tokiId.trim().toLowerCase() === q
  );
  if (exact) return exact;

  // 2. First name or substring match
  const partial = friends.find((f) => {
    const full = f.displayName.trim().toLowerCase();
    const first = full.split(/\s+/)[0] || '';
    return first === q || full.startsWith(q) || full.includes(q) || (first.length >= 2 && q.includes(first));
  });
  if (partial) return partial;

  // 3. Light fuzzy match for minor speech-to-text typos
  if (q.length >= 4) {
    let best: { friend: T; dist: number } | null = null;
    for (const f of friends) {
      const full = f.displayName.trim().toLowerCase();
      const first = full.split(/\s+/)[0] || full;
      const dist = Math.min(levenshtein(q, first), levenshtein(q, full));
      if (dist <= 2 && (!best || dist < best.dist)) {
        best = { friend: f, dist };
      }
    }
    if (best) return best.friend;
  }

  return null;
}

/**
 * Formats an incoming friend message so Toki AI clearly announces who sent it.
 */
export function formatSpokenIncomingMessage(
  senderName: string,
  message: string,
  language: 'en' | 'bn' = 'en'
): string {
  const cleanName = senderName.trim() || (language === 'bn' ? 'তোমার বন্ধু' : 'Your friend');
  const cleanMsg = message.trim();
  if (!cleanMsg) return '';
  return language === 'bn'
    ? `${cleanName} আপনাকে বলেছেন: ${cleanMsg}`
    : `${cleanName} tells you that ${cleanMsg}`;
}

/**
 * Checks whether a standby speech transcript contains the "Hey Toki!" wake phrase.
 */
export function isWakePhrase(rawText: string): boolean {
  const text = rawText.trim();
  if (!text) return false;
  return WAKE_WORD_PATTERNS.some((re) => re.test(text));
}

/**
 * Selects a random voice persona strictly different from the current persona.
 */
export function pickRandomPersona(
  current: VoicePersona,
  rng: () => number = Math.random
): VoicePersona {
  const candidates = ALL_VOICE_PERSONAS.filter((p) => p !== current);
  if (candidates.length === 0) return current;
  const idx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[Math.max(0, idx)];
}
