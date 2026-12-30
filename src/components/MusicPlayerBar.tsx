import { AnimatePresence, motion } from 'framer-motion';
import {
  Loader2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MusicTrack } from '../types/toki';
import type { UiLanguage } from '../utils/i18n';

interface MusicPlayerBarProps {
  visible: boolean;
  track: MusicTrack | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  error: string | null;
  volume: number;
  isMuted: boolean;
  uiLanguage: UiLanguage;
  onTogglePlayPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange?: (nextVolume: number) => void;
  onToggleMute: () => void;
  onClose: () => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function MusicPlayerBar({
  visible,
  track,
  isPlaying,
  isLoading,
  currentTime,
  duration,
  error,
  volume,
  isMuted,
  uiLanguage,
  onTogglePlayPause,
  onPrevious,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onClose,
}: MusicPlayerBarProps) {
  const isEn = uiLanguage === 'en';
  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.98 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-2xl rounded-2xl border border-white/[0.12] bg-[#0B0F1A]/90 px-4 py-3 shadow-[0_20px_60px_rgba(0,0,0,0.72),0_0_40px_rgba(66,133,244,0.12)] backdrop-blur-2xl lg:bottom-5"
          role="region"
          aria-label={isEn ? 'Music player' : 'মিউজিক প্লেয়ার'}
        >
          <div className="flex items-center gap-3.5">
            {/* Artwork */}
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.12] bg-gradient-to-br from-[#4285F4]/25 via-[#8B5CF6]/20 to-[#D96570]/25 text-[#93C5FD]">
              {track?.artworkUrl ? (
                <img
                  src={track.artworkUrl}
                  alt={track.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : isLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Music className="h-5 w-5" aria-hidden="true" />
              )}
            </div>

            {/* Track Info & Scrubber */}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-white">
                {track
                  ? track.title
                  : isLoading
                    ? isEn
                      ? 'Finding full song…'
                      : 'পুরো গান খোঁজা হচ্ছে…'
                    : isEn
                      ? 'No track'
                      : 'কোনো গান নেই'}
              </p>
              <p className="truncate text-[11px] text-slate-400 tabular-nums">
                {error
                  ? error
                  : track
                    ? `${track.artist} · ${formatSec(currentTime)} / ${formatSec(duration)}`
                    : isEn
                      ? 'Say "Stop music" to close'
                      : 'বন্ধ করতে বলো "গান বন্ধ করো"'}
              </p>

              <div
                onClick={(e) => {
                  if (!duration) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  onSeek(ratio * duration);
                }}
                className="mt-1.5 h-1.5 w-full cursor-pointer overflow-hidden rounded-full bg-white/12"
              >
                <div
                  className="h-full rounded-full transition-[width] duration-150"
                  style={{
                    width: `${pct}%`,
                    background: 'linear-gradient(90deg, #4285F4 0%, #8B5CF6 55%, #D96570 100%)',
                  }}
                />
              </div>
            </div>

            {/* Playback & Volume Controls */}
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onPrevious}
                disabled={!track}
                aria-label={isEn ? 'Previous track' : 'আগের গান'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35 cursor-pointer"
              >
                <SkipBack className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onTogglePlayPause}
                disabled={!track || isLoading}
                aria-label={isPlaying ? (isEn ? 'Pause' : 'বিরতি') : isEn ? 'Play' : 'চালু'}
                className="gemini-btn inline-flex h-9 w-9 items-center justify-center rounded-xl text-white transition-transform hover:scale-105 disabled:opacity-45 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 translate-x-[1px]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={onNext}
                disabled={!track}
                aria-label={isEn ? 'Next track' : 'পরের গান'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-35 cursor-pointer"
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="ml-1 hidden items-center gap-1.5 sm:flex">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? (isEn ? 'Unmute' : 'আনমিউট') : isEn ? 'Mute' : 'মিউট'}
                  title={`${Math.round((isMuted ? 0 : volume) * 100)}%`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
                {onVolumeChange && (
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((isMuted ? 0 : volume) * 100)}
                    onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                    aria-label={isEn ? 'Music volume' : 'মিউজিক ভলিউম'}
                    className="h-1 w-16 cursor-pointer appearance-none rounded-full bg-white/15 accent-[#60A5FA]"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={isEn ? 'Close music player' : 'মিউজিক প্লেয়ার বন্ধ করো'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
