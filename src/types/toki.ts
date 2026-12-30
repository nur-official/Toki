export type AgentMode = 'auto' | 'news' | 'banter';
export type DetectedIntent = 'news' | 'banter';
export type VoiceState = 'idle' | 'connecting' | 'listening' | 'processing' | 'speaking' | 'error';
export type VoiceEngineMode = 'auto' | 'live' | 'hybrid';
export type VoicePersona = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';
export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unavailable';

export interface TranscriptMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  intent?: DetectedIntent;
  routingSource?: 'manual' | 'pattern' | 'context' | 'ai';
  detectedLanguage?: 'bn' | 'banglish' | 'en';
  engine?: 'live' | 'hybrid' | 'text';
  timestamp: string;
  suggestedFollowUps?: string[];
  isStreaming?: boolean;
}

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  originalTitle?: string;
  originalSnippet: string;
  url: string;
  sourceId: string;
  sourceName: string;
  language: 'bn' | 'en';
  publishedAt: string | null;
  publishedLabel: string;
}

export interface FeedStatus {
  id: string;
  name: string;
  ok: boolean;
  itemCount: number;
  siteUrl?: string;
  format?: 'rss' | 'atom' | 'rdf';
  error?: string;
}

export interface NewsBriefPayload {
  articles: NewsArticle[];
  spokenBrief: string;
  lastUpdatedAt: string;
  freshCount: number;
  sources: FeedStatus[];
  unavailableFeeds: string[];
  activeSourceCount?: number;
  totalSourceCount?: number;
  summaryGeneratedByAi: boolean;
  isStale?: boolean;
  staleReason?: string;
  rateLimited?: boolean;
  summaryNote?: string;
  cached: boolean;
}

export interface PublicFeedInfo {
  id: string;
  name: string;
  language: 'bn' | 'en';
  siteUrl: string;
}

export interface ServerHealth {
  ok: boolean;
  geminiConfigured: boolean;
  liveSupported: boolean;
  ttsSupported: boolean;
  webSearchSupported?: boolean;
  supabaseConfigured: boolean;
  whatsappConfigured?: boolean;
  serverTime: string;
  feeds: PublicFeedInfo[];
}

export type AiPersonality = 'funny' | 'savage' | 'caring' | 'chill' | 'motivational';
export type UserMood = 'happy' | 'sad' | 'bored' | 'excited' | 'lonely' | 'relaxed' | 'angry';
export type AppSection = 'voice' | 'transcript' | 'news' | 'web' | 'connect' | 'companion' | 'games' | 'rooms' | 'whatsapp';

export interface UserPreferences {
  defaultMode: AgentMode;
  voiceEngine: VoiceEngineMode;
  voicePersona: VoicePersona;
  speechRate: number;
  volume: number;
  autoSpeak: boolean;
  preferBrowserTts: boolean;
  enabledSources: string[];
  uiLanguage: 'bn' | 'en';
  aiPersonality?: AiPersonality;
  currentMood?: UserMood | null;
}

export interface TokiError {
  code:
    | 'MIC_DENIED'
    | 'MIC_UNAVAILABLE'
    | 'NETWORK_OFFLINE'
    | 'MISSING_KEY'
    | 'QUOTA_EXCEEDED'
    | 'RATE_LIMITED'
    | 'SERVICE_UNAVAILABLE'
    | 'RSS_UNAVAILABLE'
    | 'NO_FRESH_NEWS'
    | 'AUDIO_PLAYBACK_FAILED'
    | 'SPEECH_UNSUPPORTED'
    | 'LIVE_DISCONNECTED'
    | 'UNKNOWN';
  message: string;
  retryable: boolean;
}

export interface NewsBriefingPlaybackState {
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'stopped';
  items: NewsArticle[];
  currentIndex: number;
  currentArticleId: string | null;
  currentHeadline: string | null;
  currentSourceName: string | null;
  activeTtsEngine: 'none' | 'gemini-tts' | 'browser-fallback';
  fallbackUsed: boolean;
}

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
  engine?: 'google_search' | 'google_news_rss';
  note?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string | null;
  previewUrl: string;
  youtubeVideoId?: string;
  durationSec: number;
  source: 'youtube' | 'audius' | 'itunes' | 'deezer';
}

export type MemoryCategory = 'interest' | 'music' | 'preference' | 'context';

export interface AiMemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  createdAt: string;
}

export interface DailyCompanionPayload {
  dateKey: string;
  greeting: string;
  motivation: string;
  fact: string;
  challenge: string;
  starters: string[];
  moodSuggestion: string;
}

export interface GameScoreEntry {
  id: string;
  game: 'battle' | 'truth-or-dare' | 'story' | 'meme' | 'compatibility';
  score: number;
  label: string;
  playedAt: string;
}

export interface ScheduledMessageItem {
  id: string;
  recipientLabel: string;
  text: string;
  deliverAt: string;
  createdAt: string;
  status: 'scheduled' | 'delivered';
}

export interface SecretNoteItem {
  id: string;
  question: string;
  createdAt: string;
  reported?: boolean;
}

export type TokiRoomState = 'idle' | 'thinking' | 'speaking';

export interface RoomParticipant {
  id: string;
  displayName: string;
  mood: UserMood | null;
  muted: boolean;
  isHost: boolean;
  joinedAt: string;
}

export interface RoomMessage {
  id: string;
  senderId: string;
  senderName: string;
  isToki?: boolean;
  text: string;
  createdAt: string;
}

export interface RoomSummary {
  code: string;
  name: string;
  vibe: string;
  isPublic: boolean;
  hostName: string;
  participantCount: number;
  maxParticipants: number;
  createdAt: string;
  tokiJoined?: boolean;
}

