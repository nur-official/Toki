import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Pause, Play, Send, Square, Trash2, Volume2, VolumeX } from 'lucide-react';
import type { AgentMode, NewsBriefingPlaybackState, TranscriptMessage } from '../types/toki';
import { UI_COPY, type UiLanguage } from '../utils/i18n';
import { formatBriefingCounterBn } from '../utils/speechText';

interface TranscriptPanelProps {
  uiLanguage: UiLanguage;
  messages: TranscriptMessage[];
  liveTranscript: string;
  mode: AgentMode;
  busy: boolean;
  briefing?: NewsBriefingPlaybackState;
  isMuted?: boolean;
  onPauseBriefing?: () => void;
  onResumeBriefing?: () => void;
  onStopBriefing?: () => void;
  onSendText: (text: string) => void;
  onSpeakReply: (text: string, intent?: 'news' | 'banter') => void;
  onClear: () => void;
}

export function TranscriptPanel({
  uiLanguage,
  messages,
  liveTranscript,
  mode,
  busy,
  briefing,
  isMuted,
  onPauseBriefing,
  onResumeBriefing,
  onStopBriefing,
  onSendText,
  onSpeakReply,
  onClear,
}: TranscriptPanelProps) {
  const copy = UI_COPY[uiLanguage].transcript;
  const isBriefingActive =
    briefing &&
    (briefing.status === 'loading' ||
      briefing.status === 'playing' ||
      briefing.status === 'paused');
  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isInputHovered, setIsInputHovered] = useState(false);
  const [isFrozen, setIsFrozen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const freezeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, liveTranscript]);

  // Creep frost across the chat input bar after 6s of inactivity when empty
  useEffect(() => {
    if (freezeTimerRef.current !== null) {
      window.clearTimeout(freezeTimerRef.current);
      freezeTimerRef.current = null;
    }
    if (draft.trim().length > 0 || isInputFocused || isInputHovered) {
      setIsFrozen(false);
      return;
    }
    freezeTimerRef.current = window.setTimeout(() => {
      setIsFrozen(true);
      freezeTimerRef.current = null;
    }, 6000);
    return () => {
      if (freezeTimerRef.current !== null) {
        window.clearTimeout(freezeTimerRef.current);
        freezeTimerRef.current = null;
      }
    };
  }, [draft, isInputFocused, isInputHovered]);

  const meltChatBar = () => {
    if (freezeTimerRef.current !== null) {
      window.clearTimeout(freezeTimerRef.current);
      freezeTimerRef.current = null;
    }
    setIsFrozen(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || busy) return;
    meltChatBar();
    onSendText(trimmed);
    setDraft('');
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // Clipboard blocked in some iframe contexts
    }
  };

  const counterLabel =
    briefing && isBriefingActive
      ? uiLanguage === 'en'
        ? `${briefing.currentIndex + 1}/${briefing.items.length}`
        : formatBriefingCounterBn(briefing.currentIndex, briefing.items.length)
      : '';

  return (
    <div className="flex h-full min-h-[420px] flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
        <div>
          <h2 className="text-base font-semibold text-white">{copy.title}</h2>
          <p className="mt-0.5 text-xs text-[#9AA6BE]">{copy.subtitle}</p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            aria-label={copy.clearAria}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-2.5 text-xs text-[#9AA6BE] transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.clear}
          </button>
        )}
      </div>

      {isBriefingActive && briefing.currentHeadline && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 border-b border-[#7C8CFF]/20 bg-[#7C8CFF]/[0.06] px-5 py-2.5"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#7C8CFF]">
              {briefing.status === 'playing' && (
                <span
                  className="h-1.5 w-1.5 rounded-full bg-[#7C8CFF] motion-safe:animate-pulse"
                  aria-hidden="true"
                />
              )}
              <span>
                {briefing.status === 'paused' ? copy.paused : copy.readingNow} · {counterLabel}
              </span>
              {isMuted && (
                <VolumeX className="ml-1 h-3 w-3 text-amber-300" aria-hidden="true" />
              )}
            </div>
            <p className="mt-0.5 truncate text-xs font-medium text-white">
              {briefing.currentHeadline}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onPauseBriefing && onResumeBriefing && (
              <button
                type="button"
                onClick={briefing.status === 'paused' ? onResumeBriefing : onPauseBriefing}
                aria-label={briefing.status === 'paused' ? 'Resume' : 'Pause'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#7C8CFF] text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] cursor-pointer"
              >
                {briefing.status === 'paused' ? (
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                ) : (
                  <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                )}
              </button>
            )}
            {onStopBriefing && (
              <button
                type="button"
                onClick={onStopBriefing}
                aria-label="Stop"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white/85 transition-colors hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="toki-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
        {messages.length === 0 && !liveTranscript ? (
          <motion.div
            key={`${mode}-${uiLanguage}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="flex h-full flex-col justify-center py-4"
          >
            <p className="text-sm font-medium text-white/90">{copy.emptyLead}</p>
            <div className="mt-4 flex flex-col gap-2.5">
              {copy.starters[mode].map((prompt, i) => (
                <motion.button
                  key={prompt}
                  type="button"
                  disabled={busy}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.05, duration: 0.22 }}
                  whileHover={{ x: 3 }}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => onSendText(prompt)}
                  className="min-h-[46px] rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left text-sm text-white/85 transition-colors hover:border-[#7C8CFF]/45 hover:bg-white/[0.055] hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  {prompt}
                </motion.button>
              ))}
            </div>
            <p className="mt-5 text-xs leading-relaxed text-[#9AA6BE]">{copy.emptyTip}</p>
          </motion.div>
        ) : (
          <div className="space-y-4">
            <AnimatePresence initial={false}>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isLatest = msg.id === messages[messages.length - 1]?.id;
                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div className="mb-1 flex items-center gap-2 text-[11px] text-[#9AA6BE]">
                      <span>{isUser ? copy.you : 'toki AI'}</span>
                      {!isUser && msg.intent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#7C8CFF]/90">
                            {msg.intent === 'news' ? copy.newsTag : copy.banterTag}
                            {msg.routingSource === 'manual'
                              ? ` ${copy.manualTag}`
                              : msg.routingSource === 'context'
                                ? ` ${copy.contextTag}`
                                : ''}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{msg.timestamp}</span>
                    </div>

                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-[#7C8CFF] font-medium text-[#FFFFFF]'
                          : 'border border-white/[0.08] bg-white/[0.045] text-white/95'
                      }`}
                    >
                      <p>
                        {msg.text}
                        {msg.isStreaming && (
                          <span
                            aria-hidden="true"
                            className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-xs bg-[#7C8CFF] align-middle"
                          />
                        )}
                      </p>
                    </div>

                    {!isUser && !msg.isStreaming && (
                      <div className="mt-1.5 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onSpeakReply(msg.text, msg.intent)}
                          className="inline-flex min-h-[30px] items-center gap-1 text-[11px] font-medium text-[#9AA6BE] transition-colors hover:text-[#7C8CFF] cursor-pointer"
                        >
                          <Volume2 className="h-3 w-3" aria-hidden="true" />
                          {copy.replay}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.text)}
                          className="inline-flex min-h-[30px] items-center gap-1 text-[11px] font-medium text-[#9AA6BE] transition-colors hover:text-white cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-[#7C8CFF]" aria-hidden="true" />
                              {copy.copied}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" aria-hidden="true" />
                              {copy.copy}
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {!isUser &&
                      msg.suggestedFollowUps &&
                      msg.suggestedFollowUps.length > 0 &&
                      isLatest && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          {msg.suggestedFollowUps.map((chip) => (
                            <motion.button
                              key={chip}
                              type="button"
                              disabled={busy}
                              whileTap={{ scale: 0.96 }}
                              onClick={() => onSendText(chip)}
                              className="min-h-[34px] rounded-xl border border-white/10 bg-[#0D111C] px-3 py-1.5 text-xs text-white/80 transition-colors hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] disabled:opacity-50 cursor-pointer"
                            >
                              {chip}
                            </motion.button>
                          ))}
                        </div>
                      )}
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {liveTranscript && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-col items-end"
              >
                <span className="mb-1 text-[11px] text-[#7C8CFF]">{copy.listening}</span>
                <div className="max-w-[90%] rounded-2xl border border-[#7C8CFF]/40 bg-[#7C8CFF]/10 px-4 py-2.5 text-sm text-white">
                  {liveTranscript}
                </div>
              </motion.div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        onMouseEnter={() => {
          setIsInputHovered(true);
          meltChatBar();
        }}
        onMouseLeave={() => setIsInputHovered(false)}
        onPointerDown={meltChatBar}
        className="relative flex items-center gap-2 border-t border-white/[0.07] bg-black/30 p-3.5"
      >
        <label htmlFor="toki-text-input" className="sr-only">
          {copy.inputLabel}
        </label>

        {/* Input wrapper carrying the crystalline freezing-ice effect */}
        <div
          className={`relative flex-1 overflow-hidden rounded-xl border transition-all duration-500 ${
            isFrozen
              ? 'border-sky-200/65 shadow-[0_0_24px_-4px_rgba(125,211,252,0.52)]'
              : isInputFocused
                ? 'border-[#7C8CFF]/70 shadow-[0_0_20px_-6px_rgba(124,140,255,0.45)]'
                : 'border-white/10'
          }`}
        >
          <input
            id="toki-text-input"
            type="text"
            value={draft}
            onFocus={() => {
              setIsInputFocused(true);
              meltChatBar();
            }}
            onBlur={() => setIsInputFocused(false)}
            onChange={(e) => {
              meltChatBar();
              setDraft(e.target.value);
            }}
            placeholder={copy.placeholder}
            className={`relative z-10 min-h-[44px] w-full bg-[#090D18]/90 px-3.5 text-sm text-white transition-colors duration-500 focus:outline-none ${
              isFrozen ? 'placeholder:text-sky-100/75' : 'placeholder:text-[#9AA6BE]/70'
            }`}
          />

          {/* Animated frost/ice glass sheen when user leaves chat idle */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-20 transition-opacity duration-700 ease-out ${
              isFrozen ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <div className="chat-frost-layer absolute inset-0 rounded-xl" />
            <div className="chat-frost-sheen absolute inset-0 rounded-xl" />

            {/* Left corner frost crystals */}
            <svg
              viewBox="0 0 64 44"
              className="chat-frost-crystal absolute inset-y-0 left-0 h-full w-16 text-sky-100/90"
              fill="none"
            >
              <path
                d="M0 0 L18 14 L8 22 M18 14 L32 8 M18 14 L22 28 M0 18 L12 26 M0 44 L16 32 L28 38 M16 32 L10 20 M16 32 L26 24"
                stroke="currentColor"
                strokeWidth="1.15"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="18" cy="14" r="1.4" fill="white" opacity="0.9" />
              <circle cx="32" cy="8" r="1.1" fill="#E0F2FE" opacity="0.8" />
              <circle cx="16" cy="32" r="1.3" fill="white" opacity="0.85" />
            </svg>

            {/* Right corner frost crystals */}
            <svg
              viewBox="0 0 64 44"
              className="chat-frost-crystal absolute inset-y-0 right-0 h-full w-16 text-sky-100/90"
              fill="none"
              style={{ animationDelay: '1.1s' }}
            >
              <path
                d="M64 0 L46 13 L56 21 M46 13 L33 7 M46 13 L42 26 M64 16 L51 25 M64 44 L48 31 L36 37 M48 31 L55 19 M48 31 L38 22"
                stroke="currentColor"
                strokeWidth="1.15"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="46" cy="13" r="1.4" fill="white" opacity="0.9" />
              <circle cx="33" cy="7" r="1.1" fill="#E0F2FE" opacity="0.8" />
              <circle cx="48" cy="31" r="1.3" fill="white" opacity="0.85" />
            </svg>

            {/* Tiny sparkling ice flecks */}
            <span className="absolute left-[34%] top-[22%] h-1 w-1 rounded-full bg-white/85 shadow-[0_0_6px_#BAE6FD]" />
            <span className="absolute left-[58%] bottom-[26%] h-1 w-1 rounded-full bg-sky-100/80 shadow-[0_0_6px_#BAE6FD]" />
            <span className="absolute left-[72%] top-[30%] h-[3px] w-[3px] rounded-full bg-white/75" />
          </div>
        </div>

        <motion.button
          type="submit"
          whileTap={{ scale: 0.94 }}
          disabled={!draft.trim() || busy}
          aria-label={copy.sendAria}
          className="gemini-btn inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white transition-all hover:scale-105 disabled:opacity-35 cursor-pointer"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </motion.button>
      </form>
    </div>
  );
}
