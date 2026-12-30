import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Search,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { WebSearchResult } from '../types/toki';
import { UI_COPY, type UiLanguage } from '../utils/i18n';

const RECENT_STORAGE_KEY = 'toki_web_recent_queries_v1';
const MAX_RECENT = 5;

function loadRecentQueries(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 1).slice(0, MAX_RECENT)
      : [];
  } catch {
    return [];
  }
}

function saveRecentQueries(list: string[]): void {
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // Ignore storage quota errors
  }
}

function isSafeDisplayHref(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatSearchTime(iso: string, uiLanguage: UiLanguage): string {
  try {
    return new Intl.DateTimeFormat(uiLanguage === 'en' ? 'en-US' : 'bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

export interface ExternalWebSearchRequest {
  query: string;
  nonce: number;
  autoSpeak?: boolean;
}

interface WebSearchPanelProps {
  uiLanguage: UiLanguage;
  isSpeaking: boolean;
  externalSearch?: ExternalWebSearchRequest | null;
  externalResult?: WebSearchResult | null;
  externalLoading?: boolean;
  externalError?: string | null;
  onSpeakText: (text: string) => void;
  onStopAudio: () => void;
}

export function WebSearchPanel({
  uiLanguage,
  isSpeaking,
  externalSearch,
  externalResult,
  externalLoading = false,
  externalError = null,
  onSpeakText,
  onStopAudio,
}: WebSearchPanelProps) {
  const copy = UI_COPY[uiLanguage].webSearch;
  const [queryInput, setQueryInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WebSearchResult | null>(null);
  const [recentQueries, setRecentQueries] = useState<string[]>(() => loadRecentQueries());
  const [copied, setCopied] = useState(false);
  const [activeSpokenQuery, setActiveSpokenQuery] = useState<string | null>(null);

  const lastExternalNonceRef = useRef<number>(0);

  const runSearch = useCallback(
    async (rawQuery: string, autoSpeak = false) => {
      const trimmed = rawQuery.trim();
      if (trimmed.length < 2) return;

      setQueryInput(trimmed);
      setLoading(true);
      setError(null);
      setActiveSpokenQuery(null);

      try {
        const res = await fetch('/api/web-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: trimmed,
            language: uiLanguage,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as WebSearchResult & {
          message?: string;
        };

        if (!res.ok) {
          throw new Error(data.message || copy.errorFallback);
        }

        setResult(data);

        setRecentQueries((prev) => {
          const next = [
            trimmed,
            ...prev.filter((q) => q.toLowerCase() !== trimmed.toLowerCase()),
          ].slice(0, MAX_RECENT);
          saveRecentQueries(next);
          return next;
        });

        if (autoSpeak && data.summary) {
          setActiveSpokenQuery(data.query);
          onSpeakText(data.summary);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : copy.errorFallback);
      } finally {
        setLoading(false);
      }
    },
    [copy.errorFallback, onSpeakText, uiLanguage]
  );

  useEffect(() => {
    if (
      externalSearch &&
      externalSearch.query.trim().length >= 2 &&
      externalSearch.nonce !== lastExternalNonceRef.current
    ) {
      lastExternalNonceRef.current = externalSearch.nonce;
      void runSearch(externalSearch.query, Boolean(externalSearch.autoSpeak));
    }
  }, [externalSearch, runSearch]);

  // Immediately mirror results/status pushed from voice commands or Gemini Live tool calls
  useEffect(() => {
    if (!externalResult) return;
    setResult(externalResult);
    setQueryInput(externalResult.query);
    setError(null);
    setRecentQueries((prev) => {
      const next = [
        externalResult.query,
        ...prev.filter((q) => q.toLowerCase() !== externalResult.query.toLowerCase()),
      ].slice(0, MAX_RECENT);
      saveRecentQueries(next);
      return next;
    });
  }, [externalResult]);

  useEffect(() => {
    if (externalLoading) {
      setLoading(true);
      setError(null);
    } else {
      setLoading(false);
    }
  }, [externalLoading]);

  useEffect(() => {
    if (externalError) {
      setError(externalError);
    }
  }, [externalError]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(queryInput);
  };

  const handleCopy = async () => {
    if (!result?.summary) return;
    try {
      await navigator.clipboard.writeText(result.summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const handleClearRecent = () => {
    setRecentQueries([]);
    saveRecentQueries([]);
  };

  const isReadingThisResult = Boolean(isSpeaking && result && activeSpokenQuery === result.query);

  const handleToggleSpeech = () => {
    if (!result?.summary) return;
    if (isReadingThisResult) {
      onStopAudio();
      setActiveSpokenQuery(null);
      return;
    }
    setActiveSpokenQuery(result.query);
    onSpeakText(result.summary);
  };

  const safeSources = result ? result.sources.filter((s) => isSafeDisplayHref(s.url)) : [];

  return (
    <div className="flex h-full min-h-[420px] flex-col">
      {/* Header */}
      <div className="border-b border-white/[0.07] px-5 py-3.5">
        <h2 className="text-base font-semibold text-white">{copy.title}</h2>
        <p className="mt-0.5 text-xs text-[#9AA6BE]">{copy.subtitle}</p>
      </div>

      {/* Search Form */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-b border-white/[0.07] bg-white/[0.015] px-4 py-3"
      >
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9AA6BE]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder={copy.placeholder}
            aria-label={copy.inputLabel}
            maxLength={240}
            className="min-h-[42px] w-full rounded-xl border border-white/10 bg-[#090D18] pl-9 pr-8 text-sm text-white placeholder:text-[#9AA6BE]/70 focus:border-[#7C8CFF]/60 focus:outline-none"
          />
          {queryInput && !loading && (
            <button
              type="button"
              onClick={() => setQueryInput('')}
              aria-label="Clear search query"
              className="absolute right-2 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-[#9AA6BE] hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={loading || queryInput.trim().length < 2}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#7C8CFF] px-4 text-xs sm:text-sm font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] disabled:opacity-45 whitespace-nowrap cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Globe className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{loading ? copy.searching : copy.searchBtn}</span>
        </button>
      </form>

      {/* Content Area */}
      <div className="toki-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
        {loading && (
          <div className="space-y-3" aria-busy="true">
            <div className="h-28 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />
            <div className="h-14 animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.025]" />
            <div className="h-14 animate-pulse rounded-xl border border-white/[0.06] bg-white/[0.025]" />
          </div>
        )}

        {error && !loading && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/30 bg-rose-950/30 p-4 text-sm text-rose-100"
          >
            <p className="leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={() => void runSearch(queryInput)}
              className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/35 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.retry}
            </button>
          </div>
        )}

        {!loading && result && (
          <motion.div
            key={result.searchedAt}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            className="space-y-4"
          >
            {/* Grounded Summary Card */}
            <div className="rounded-2xl border border-[#7C8CFF]/25 bg-[#7C8CFF]/[0.055] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{result.query}</p>
                  <p className="mt-0.5 text-[11px] text-[#9AA6BE] tabular-nums">
                    {copy.updatedPrefix} {formatSearchTime(result.searchedAt, uiLanguage)} ·{' '}
                    {result.engine === 'google_news_rss'
                      ? 'Google News RSS'
                      : result.grounded
                        ? copy.groundedNote
                        : copy.ungroundedNote}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {result.summary && (
                    <>
                      <button
                        type="button"
                        onClick={handleToggleSpeech}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] whitespace-nowrap cursor-pointer"
                      >
                        {isReadingThisResult ? (
                          <>
                            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                            {copy.stopAudio}
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {copy.listen}
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy()}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-white/12 bg-white/[0.04] px-2.5 text-xs font-medium text-white/85 transition-colors hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] whitespace-nowrap cursor-pointer"
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5 text-[#7C8CFF]" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copied ? copy.copied : copy.copy}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {result.note && (
                <p className="mt-2.5 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
                  {result.note}
                </p>
              )}

              <p className="mt-3 text-sm leading-relaxed text-slate-100">
                {result.summary || copy.noSummary}
              </p>
            </div>

            {/* Verified Web Citations */}
            {safeSources.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-[#9AA6BE]">
                  {copy.sourcesTitle} ({safeSources.length})
                </h3>
                <ul className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.07] bg-white/[0.02] overflow-hidden">
                  {safeSources.map((src, idx) => (
                    <li key={src.url}>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-white/[0.045]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium leading-snug text-white transition-colors group-hover:text-[#7C8CFF] line-clamp-2">
                            <span className="mr-2 font-mono text-[11px] text-[#7C8CFF]/90 tabular-nums">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            {src.title}
                          </p>
                          <p className="mt-1 font-mono text-[11px] text-[#9AA6BE] truncate tabular-nums">
                            {src.domain}
                            {src.publishedLabel ? ` · ${src.publishedLabel}` : ''}
                          </p>
                        </div>
                        <ExternalLink
                          className="mt-1 h-3.5 w-3.5 shrink-0 text-[#9AA6BE] opacity-60 transition-opacity group-hover:text-[#7C8CFF] group-hover:opacity-100"
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </motion.div>
        )}

        {/* Empty State & Quick Suggestions */}
        {!loading && !result && (
          <div className="flex flex-col items-center py-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#7C8CFF]/25 bg-[#7C8CFF]/10 text-[#7C8CFF]">
              <Globe className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-3 text-sm sm:text-base font-semibold text-white">
              {copy.emptyTitle}
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#9AA6BE]">
              {copy.emptyBody}
            </p>
          </div>
        )}

        {/* Topic Suggestions */}
        {!loading && (
          <div className="space-y-3 border-t border-white/[0.06] pt-4">
            <p className="text-xs font-medium text-[#9AA6BE]">{copy.suggestedLabel}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {copy.suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void runSearch(suggestion)}
                  className="flex min-h-[40px] items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-3.5 py-2 text-left text-xs font-medium text-white/85 transition-colors hover:border-[#7C8CFF]/45 hover:bg-[#7C8CFF]/[0.06] hover:text-white cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#7C8CFF]/85" aria-hidden="true" />
                  <span className="truncate">{suggestion}</span>
                </button>
              ))}
            </div>

            {recentQueries.length > 0 && (
              <div className="pt-2">
                <div className="flex items-center justify-between text-xs text-[#9AA6BE]">
                  <span>{copy.recentLabel}</span>
                  <button
                    type="button"
                    onClick={handleClearRecent}
                    className="text-[11px] hover:text-white cursor-pointer"
                  >
                    {copy.clearRecent}
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {recentQueries.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void runSearch(q)}
                      className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-xs text-[#9AA6BE] transition-colors hover:border-[#7C8CFF]/40 hover:text-white cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
