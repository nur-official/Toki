import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, MessageSquare, X } from 'lucide-react';
import { TokiLogo } from './TokiLogo';
import type {
  PublicFeedInfo,
  ServerHealth,
  UserPreferences,
  VoiceEngineMode,
  VoicePersona,
} from '../types/toki';
import { UI_COPY } from '../utils/i18n';

interface SettingsDrawerProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  onUpdate: (next: UserPreferences) => void;
  feeds: PublicFeedInfo[];
  health: ServerHealth | null;
  whatsappLinked?: boolean;
  onOpenWhatsApp?: () => void;
}

const PERSONA_IDS: VoicePersona[] = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'];
const ENGINE_IDS: VoiceEngineMode[] = ['auto', 'live', 'hybrid'];

export function SettingsDrawer({
  open,
  onClose,
  preferences,
  onUpdate,
  feeds,
  health,
  whatsappLinked = false,
  onOpenWhatsApp,
}: SettingsDrawerProps) {
  const copy = UI_COPY[preferences.uiLanguage].settings;

  const toggleFeed = (feedId: string) => {
    const exists = preferences.enabledSources.includes(feedId);
    const next = exists
      ? preferences.enabledSources.filter((id) => id !== feedId)
      : [...preferences.enabledSources, feedId];
    if (next.length === 0) return;
    onUpdate({ ...preferences, enabledSources: next });
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={copy.title}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-white/10 bg-[#0D1017] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
              <h2 className="font-display text-lg font-semibold text-white">{copy.title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={copy.closeAria}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-[#9AA6BE] transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="toki-scrollbar flex-1 space-y-7 overflow-y-auto px-6 py-6">
              {/* Interface Language Switch */}
              <section>
                <h3 className="text-sm font-semibold text-white">{copy.languageTitle}</h3>
                <p className="mt-1 text-xs text-[#9AA6BE]">{copy.languageDesc}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {[
                    { id: 'bn' as const, label: 'বাংলা' },
                    { id: 'en' as const, label: 'English' },
                  ].map((lang) => {
                    const active = preferences.uiLanguage === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => onUpdate({ ...preferences, uiLanguage: lang.id })}
                        className={`min-h-[42px] rounded-xl border px-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-[#7C8CFF]/60 bg-[#7C8CFF]/12 text-[#7C8CFF]'
                            : 'border-white/[0.08] bg-white/[0.02] text-white/80 hover:border-white/20'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* WhatsApp Remote Control Shortcut */}
              {onOpenWhatsApp && (
                <section>
                  <button
                    type="button"
                    onClick={onOpenWhatsApp}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#25D366]/30 bg-[#25D366]/[0.07] px-4 py-3 text-left transition-colors hover:border-[#25D366]/55 hover:bg-[#25D366]/[0.12] cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#25D366]">
                        <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white">
                          {preferences.uiLanguage === 'bn'
                            ? 'হোয়াটসঅ্যাপ রিমোট কন্ট্রোল'
                            : 'WhatsApp Remote Control'}
                        </div>
                        <div className="truncate text-[11px] text-[#9AA6BE]">
                          {whatsappLinked
                            ? preferences.uiLanguage === 'bn'
                              ? 'সংযুক্ত — গান ও চ্যাট নিয়ন্ত্রণ চালু'
                              : 'Connected — control music & chat from WhatsApp'
                            : preferences.uiLanguage === 'bn'
                              ? 'WhatsApp দিয়ে গান, ভলিউম ও চ্যাট নিয়ন্ত্রণ করো'
                              : 'Control Toki music, volume & chat via WhatsApp'}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#25D366]" aria-hidden="true" />
                  </button>
                </section>
              )}

              {/* Voice Engine */}
              <section>
                <h3 className="text-sm font-semibold text-white">{copy.voiceEngine}</h3>
                <div className="mt-3 space-y-2">
                  {ENGINE_IDS.map((id) => {
                    const active = preferences.voiceEngine === id;
                    const opt = copy.engines[id];
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdate({ ...preferences, voiceEngine: id })}
                        className={`flex w-full items-start justify-between rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#7C8CFF]/60 bg-[#7C8CFF]/[0.08] text-white'
                            : 'border-white/[0.08] bg-white/[0.02] text-white/80 hover:border-white/20'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold">{opt.label}</div>
                          <div className="mt-0.5 text-xs text-[#9AA6BE]">{opt.desc}</div>
                        </div>
                        <span
                          className={`mt-1 h-2.5 w-2.5 rounded-full ${
                            active ? 'bg-[#7C8CFF]' : 'bg-white/15'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Voice Persona */}
              <section>
                <h3 className="text-sm font-semibold text-white">{copy.voicePersona}</h3>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {PERSONA_IDS.map((id) => {
                    const active = preferences.voicePersona === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onUpdate({ ...preferences, voicePersona: id })}
                        className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#7C8CFF]/60 bg-[#7C8CFF]/[0.08] text-white'
                            : 'border-white/[0.08] bg-white/[0.02] text-white/80 hover:border-white/20'
                        }`}
                      >
                        <div className="text-sm font-medium">{id}</div>
                        <div className="text-[11px] text-[#9AA6BE]">{copy.personaNotes[id]}</div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Playback Controls */}
              <section className="space-y-4">
                <h3 className="text-sm font-semibold text-white">{copy.audioPrefs}</h3>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-sm text-white/85">{copy.autoSpeak}</span>
                  <input
                    type="checkbox"
                    checked={preferences.autoSpeak}
                    onChange={(e) => onUpdate({ ...preferences, autoSpeak: e.target.checked })}
                    className="h-5 w-5 accent-[#7C8CFF]"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-sm text-white/85">{copy.preferBrowserTts}</span>
                  <input
                    type="checkbox"
                    checked={preferences.preferBrowserTts}
                    onChange={(e) =>
                      onUpdate({ ...preferences, preferBrowserTts: e.target.checked })
                    }
                    className="h-5 w-5 accent-[#7C8CFF]"
                  />
                </label>

                <div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-white/85">{copy.speechRate}</span>
                    <span className="font-mono text-xs tabular-nums text-[#7C8CFF]">
                      {preferences.speechRate.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.75"
                    max="1.3"
                    step="0.05"
                    value={preferences.speechRate}
                    onChange={(e) =>
                      onUpdate({ ...preferences, speechRate: Number(e.target.value) })
                    }
                    className="mt-2 w-full accent-[#7C8CFF]"
                  />
                </div>
              </section>

              {/* Bangladesh RSS Sources */}
              <section>
                <h3 className="text-sm font-semibold text-white">{copy.newsSources}</h3>
                <p className="mt-1 text-xs text-[#9AA6BE]">{copy.newsSourcesHint}</p>
                <div className="mt-3 divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-white/[0.02]">
                  {feeds.map((feed) => {
                    const checked = preferences.enabledSources.includes(feed.id);
                    return (
                      <label
                        key={feed.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white truncate">{feed.name}</div>
                          <div className="text-[11px] text-[#9AA6BE]">
                            {feed.language === 'bn'
                              ? copy.banglaLabel
                              : copy.englishTranslatedLabel}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFeed(feed.id)}
                          className="h-5 w-5 accent-[#7C8CFF]"
                        />
                      </label>
                    );
                  })}
                </div>
              </section>

              {/* Server Capability Summary */}
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 text-xs leading-relaxed text-[#9AA6BE]">
                <div className="font-semibold text-white">{copy.serverStatus}</div>
                <p className="mt-1.5">
                  {copy.geminiService}{' '}
                  <span className={health?.geminiConfigured ? 'text-[#7C8CFF]' : 'text-amber-300'}>
                    {health?.geminiConfigured ? copy.connected : copy.notConfigured}
                  </span>
                </p>
                <p className="mt-1">
                  {copy.chatStorage}{' '}
                  <span className="text-white/80">{copy.chatStorageValue}</span>
                </p>
                <p className="mt-2 text-[11px] text-[#9AA6BE]/80">{copy.serverKeyNote}</p>
              </section>

              {/* About toki AI */}
              <section className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                <TokiLogo size="sm" surface="dark" />
                <p className="mt-2.5 text-sm font-medium text-white">{copy.tagline}</p>
                <p className="mt-0.5 text-xs text-[#9AA6BE]">{copy.subTagline}</p>
                <p className="mt-2.5 text-[11px] leading-relaxed text-[#9AA6BE]/85">
                  {copy.aboutBody}
                </p>
              </section>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
