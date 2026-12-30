import type { UserPreferences } from '../types/toki';

const STORAGE_KEY = 'toki_ai_preferences_v1';

const VALID_FEED_IDS = new Set([
  'bbc-bangla',
  'prothom-alo',
  'daily-star',
  'jagonews24',
  'dw-bangla',
]);

const VALID_PERSONALITIES = new Set(['funny', 'savage', 'caring', 'chill', 'motivational']);
const VALID_MOODS = new Set(['happy', 'sad', 'bored', 'excited', 'lonely', 'relaxed', 'angry']);

export const DEFAULT_PREFERENCES: UserPreferences = {
  defaultMode: 'auto',
  voiceEngine: 'auto',
  voicePersona: 'Zephyr',
  speechRate: 1.0,
  volume: 1.0,
  autoSpeak: true,
  preferBrowserTts: false,
  enabledSources: ['bbc-bangla', 'prothom-alo', 'daily-star', 'jagonews24', 'dw-bangla'],
  uiLanguage: 'bn',
  aiPersonality: 'chill',
  currentMood: null,
};

export function loadPreferences(): UserPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    const cleanedSources = Array.isArray(parsed.enabledSources)
      ? parsed.enabledSources.filter(
          (s): s is string => typeof s === 'string' && VALID_FEED_IDS.has(s)
        )
      : [];
    return {
      defaultMode:
        parsed.defaultMode === 'news' || parsed.defaultMode === 'banter' || parsed.defaultMode === 'auto'
          ? parsed.defaultMode
          : DEFAULT_PREFERENCES.defaultMode,
      voiceEngine:
        parsed.voiceEngine === 'live' || parsed.voiceEngine === 'hybrid' || parsed.voiceEngine === 'auto'
          ? parsed.voiceEngine
          : DEFAULT_PREFERENCES.voiceEngine,
      voicePersona:
        parsed.voicePersona === 'Zephyr' ||
        parsed.voicePersona === 'Kore' ||
        parsed.voicePersona === 'Puck' ||
        parsed.voicePersona === 'Charon' ||
        parsed.voicePersona === 'Fenrir'
          ? parsed.voicePersona
          : DEFAULT_PREFERENCES.voicePersona,
      speechRate:
        typeof parsed.speechRate === 'number' && parsed.speechRate >= 0.75 && parsed.speechRate <= 1.35
          ? parsed.speechRate
          : DEFAULT_PREFERENCES.speechRate,
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : DEFAULT_PREFERENCES.volume,
      autoSpeak: typeof parsed.autoSpeak === 'boolean' ? parsed.autoSpeak : DEFAULT_PREFERENCES.autoSpeak,
      preferBrowserTts:
        typeof parsed.preferBrowserTts === 'boolean'
          ? parsed.preferBrowserTts
          : DEFAULT_PREFERENCES.preferBrowserTts,
      enabledSources:
        cleanedSources.length > 0 ? cleanedSources : DEFAULT_PREFERENCES.enabledSources,
      uiLanguage:
        parsed.uiLanguage === 'en' || parsed.uiLanguage === 'bn'
          ? parsed.uiLanguage
          : DEFAULT_PREFERENCES.uiLanguage,
      aiPersonality:
        typeof parsed.aiPersonality === 'string' && VALID_PERSONALITIES.has(parsed.aiPersonality)
          ? (parsed.aiPersonality as UserPreferences['aiPersonality'])
          : DEFAULT_PREFERENCES.aiPersonality,
      currentMood:
        typeof parsed.currentMood === 'string' && VALID_MOODS.has(parsed.currentMood)
          ? (parsed.currentMood as UserPreferences['currentMood'])
          : null,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

