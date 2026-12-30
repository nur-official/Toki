import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  ExternalLink,
  Newspaper,
  Pause,
  Play,
  RefreshCw,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { NewsArticle, NewsBriefPayload, NewsBriefingPlaybackState } from '../types/toki';
import { UI_COPY, type UiLanguage } from '../utils/i18n';
import { formatBriefingCounterBn } from '../utils/speechText';

interface NewsBriefPanelProps {
  uiLanguage: UiLanguage;
  news: NewsBriefPayload | null;
  loading: boolean;
  error: string | null;
  briefing: NewsBriefingPlaybackState;
  isMuted: boolean;
  onRefresh: () => void;
  onStartBriefing: (articles: NewsArticle[], startIndex?: number) => void;
  onPauseBriefing: () => void;
  onResumeBriefing: () => void;
  onStopBriefing: () => void;
  onNextBriefing: () => void;
}

function formatUpdatedAt(iso: string | undefined, uiLanguage: UiLanguage): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(uiLanguage === 'en' ? 'en-US' : 'bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Dhaka',
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

export function NewsBriefPanel({
  uiLanguage,
  news,
  loading,
  error,
  briefing,
  isMuted,
  onRefresh,
  onStartBriefing,
  onPauseBriefing,
  onResumeBriefing,
  onStopBriefing,
  onNextBriefing,
}: NewsBriefPanelProps) {
  const copy = UI_COPY[uiLanguage].news;
  const itemRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const isBriefingActive =
    briefing.status === 'loading' ||
    briefing.status === 'playing' ||
    briefing.status === 'paused';
  const counterLabel =
    uiLanguage === 'en'
      ? `${briefing.currentIndex + 1}/${briefing.items.length}`
      : formatBriefingCounterBn(briefing.currentIndex, briefing.items.length);
  const hasNext =
    isBriefingActive && briefing.currentIndex >= 0 && briefing.currentIndex < briefing.items.length - 1;

  useEffect(() => {
    if (!briefing.currentArticleId || !isBriefingActive) return;
    const node = itemRefs.current[briefing.currentArticleId];
    node?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [briefing.currentArticleId, isBriefingActive]);

  const engineLabel =
    briefing.activeTtsEngine === 'browser-fallback'
      ? copy.engineBrowser
      : briefing.activeTtsEngine === 'gemini-tts'
        ? copy.engineGemini
        : '';

  return (
    <div className="flex h-full min-h-[420px] flex-col">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-white">{copy.title}</h2>
          <p className="mt-0.5 text-xs text-[#9AA6BE] tabular-nums">
            {news?.lastUpdatedAt
              ? `${copy.updatedPrefix} ${formatUpdatedAt(news.lastUpdatedAt, uiLanguage)} · ${news.articles.length}${uiLanguage === 'en' ? ' ' : ''}${copy.storiesUnit}${
                  typeof news.activeSourceCount === 'number' && typeof news.totalSourceCount === 'number'
                    ? ` · ${news.activeSourceCount}/${news.totalSourceCount} ${copy.sourcesUnit}`
                    : ''
                }`
              : copy.subtitleFallback}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {loading ? copy.refreshing : copy.refresh}
        </button>
      </div>

      <div className="toki-scrollbar flex-1 space-y-4 overflow-y-auto p-5">
        {loading && !news && (
          <div className="space-y-3" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]"
              />
            ))}
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/25 bg-rose-950/30 p-4 text-sm text-rose-100">
            <p>{error}</p>
            <button
              type="button"
              onClick={onRefresh}
              className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/35 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.retry}
            </button>
          </div>
        )}

        {!loading && news && news.articles.length === 0 && !error && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Newspaper className="h-8 w-8 text-[#9AA6BE]" aria-hidden="true" />
            <p className="mt-3 text-sm font-medium text-white">{copy.emptyTitle}</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#9AA6BE]">{copy.emptyBody}</p>
            <button
              type="button"
              onClick={onRefresh}
              className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#A78BFA] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.reload}
            </button>
          </div>
        )}

        {news && news.articles.length > 0 && (
          <>
            {news.isStale && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100"
              >
                <span className="leading-relaxed">{news.staleReason || copy.staleFallback}</span>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="shrink-0 font-semibold text-[#7C8CFF] hover:underline cursor-pointer"
                >
                  {copy.refresh}
                </button>
              </div>
            )}

            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="rounded-2xl border border-[#7C8CFF]/25 bg-[#7C8CFF]/[0.06] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#7C8CFF]">
                    {briefing.status === 'playing' && (
                      <span
                        className="h-2 w-2 rounded-full bg-[#7C8CFF] motion-safe:animate-pulse"
                        aria-hidden="true"
                      />
                    )}
                    {briefing.status === 'loading'
                      ? copy.preparing
                      : briefing.status === 'playing'
                        ? `${copy.readingNow}${counterLabel ? ` · ${counterLabel}` : ''}`
                        : briefing.status === 'paused'
                          ? `${copy.paused}${counterLabel ? ` · ${counterLabel}` : ''}`
                          : copy.spokenSummary}
                  </span>
                  {isBriefingActive && engineLabel && (
                    <span className="text-[11px] text-[#9AA6BE]">· {engineLabel}</span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isBriefingActive ? (
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.95 }}
                      onClick={() => onStartBriefing(news.articles, 0)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] whitespace-nowrap cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {copy.listenAll}
                    </motion.button>
                  ) : (
                    <>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.95 }}
                        onClick={
                          briefing.status === 'paused' ? onResumeBriefing : onPauseBriefing
                        }
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] whitespace-nowrap cursor-pointer"
                      >
                        {briefing.status === 'paused' ? (
                          <>
                            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                            {copy.resume}
                          </>
                        ) : (
                          <>
                            <Pause className="h-3 w-3 fill-current" aria-hidden="true" />
                            {copy.pause}
                          </>
                        )}
                      </motion.button>

                      {hasNext && (
                        <button
                          type="button"
                          onClick={onNextBriefing}
                          aria-label={copy.nextAria}
                          title={copy.nextAria}
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-white/15 bg-white/[0.06] text-white/90 transition-colors hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] cursor-pointer"
                        >
                          <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={onStopBriefing}
                        aria-label={copy.stop}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors hover:border-rose-400/50 hover:text-rose-200 whitespace-nowrap cursor-pointer"
                      >
                        <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                        {copy.stop}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {isBriefingActive && briefing.currentHeadline ? (
                <div className="mt-3 rounded-xl border border-[#7C8CFF]/25 bg-black/20 px-3 py-2">
                  <p className="text-sm font-semibold leading-snug text-white">
                    {briefing.currentHeadline}
                  </p>
                  {briefing.currentSourceName && (
                    <p className="mt-1 text-[11px] text-[#9AA6BE]">
                      {copy.sourcePrefix} {briefing.currentSourceName}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-2.5 text-sm leading-relaxed text-white/90">{news.spokenBrief}</p>
              )}

              {isBriefingActive && isMuted && (
                <p className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] text-amber-200">
                  <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{copy.mutedNote}</span>
                </p>
              )}
            </motion.div>

            {news.summaryNote && (
              <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
                {news.summaryNote}
              </p>
            )}

            {news.sources && news.sources.length > 0 && (
              <details className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2 text-xs text-[#9AA6BE]">
                <summary className="cursor-pointer select-none font-medium text-white/80 hover:text-white">
                  {copy.sourcesHealth} ({news.sources.filter((s) => s.ok).length}/{news.sources.length}{' '}
                  {copy.sourcesActive})
                </summary>
                <ul className="mt-2.5 space-y-1.5 border-t border-white/[0.06] pt-2">
                  {news.sources.map((src) => (
                    <li key={src.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-white/80">
                        {src.name}
                        {src.format ? ` · ${src.format.toUpperCase()}` : ''}
                      </span>
                      <span
                        className={`tabular-nums shrink-0 ${
                          src.ok ? 'text-[#7C8CFF]' : 'text-amber-300/90'
                        }`}
                      >
                        {src.ok ? `${src.itemCount}` : copy.unavailable}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <ul className="space-y-1">
              {news.articles.map((article, idx) => {
                const isCurrent = isBriefingActive && briefing.currentArticleId === article.id;
                const isCurrentPaused = isCurrent && briefing.status === 'paused';

                return (
                  <motion.li
                    key={article.id}
                    ref={(el) => {
                      itemRefs.current[article.id] = el;
                    }}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(idx * 0.045, 0.25), duration: 0.24 }}
                    className={`px-3.5 py-3.5 transition-colors border ${
                      isCurrent
                        ? 'rounded-2xl border-[#7C8CFF]/45 bg-[#7C8CFF]/[0.07]'
                        : 'border-transparent border-b-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[11px] text-[#9AA6BE]">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-[#7C8CFF]/90">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-white/80 truncate">{article.sourceName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums shrink-0">{article.publishedLabel}</span>
                      </div>
                      {isCurrent && (
                        <span className="shrink-0 font-semibold text-[#7C8CFF]">
                          {isCurrentPaused ? copy.paused : copy.playing}
                        </span>
                      )}
                    </div>

                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`group mt-1.5 inline-flex items-start gap-1.5 text-sm font-semibold leading-snug transition-colors hover:text-[#7C8CFF] ${
                        isCurrent ? 'text-[#7C8CFF]' : 'text-white'
                      }`}
                    >
                      <span>{article.title}</span>
                      <ExternalLink
                        className="mt-1 h-3.5 w-3.5 shrink-0 opacity-45 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    </a>

                    {article.summary && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[#9AA6BE]">
                        {article.summary}
                      </p>
                    )}

                    <div className="mt-2 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          if (isCurrent) {
                            if (isCurrentPaused) {
                              onResumeBriefing();
                            } else {
                              onPauseBriefing();
                            }
                          } else {
                            onStartBriefing(news.articles, idx);
                          }
                        }}
                        className={`inline-flex min-h-[32px] items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          isCurrent
                            ? 'text-[#7C8CFF] hover:text-white'
                            : 'text-white/65 hover:text-[#7C8CFF]'
                        }`}
                      >
                        {isCurrent && !isCurrentPaused ? (
                          <>
                            <Pause className="h-3 w-3 fill-current" aria-hidden="true" />
                            {copy.pauseHere}
                          </>
                        ) : isCurrentPaused ? (
                          <>
                            <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                            {copy.resume}
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3 w-3" aria-hidden="true" />
                            {copy.playFromHere}
                          </>
                        )}
                      </button>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
