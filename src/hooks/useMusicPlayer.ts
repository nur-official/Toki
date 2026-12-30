import { useCallback, useEffect, useRef, useState } from 'react';
import type { MusicTrack } from '../types/toki';

interface UseMusicPlayerOptions {
  volume: number;
  isMuted: boolean;
  duckAudio: boolean;
}

interface YTPlayerInstance {
  loadVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState?: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YouTube API timed out'));
    }, 10000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (prevReady) prevReady();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube Player unavailable'));
    };

    const existing = document.querySelector('script[data-toki-yt-api="1"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.dataset.tokiYtApi = '1';
      script.onerror = () => {
        window.clearTimeout(timeout);
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube API'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export function useMusicPlayer({ volume, isMuted, duckAudio }: UseMusicPlayerOptions) {
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPollRef = useRef<number | null>(null);
  const activeEngineRef = useRef<'audio' | 'youtube' | null>(null);
  const skippedCountRef = useRef(0);

  const queueRef = useRef<MusicTrack[]>([]);
  const indexRef = useRef(0);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(isMuted);
  const duckRef = useRef(duckAudio);
  const playTrackAtRef = useRef<((list: MusicTrack[], index: number) => Promise<boolean>) | null>(
    null
  );

  const currentTrack = queue[currentIndex] ?? null;

  const getEffectiveVolume = useCallback(() => {
    const clamped = Math.max(0, Math.min(1, volumeRef.current));
    if (mutedRef.current) return 0;
    // Gentle duck only while Toki is actively speaking so songs stay rich and loud
    return duckRef.current ? Math.min(clamped, 0.42) : clamped;
  }, []);

  const applyEffectiveVolume = useCallback(() => {
    const eff = getEffectiveVolume();
    const el = audioRef.current;
    if (el) {
      el.muted = mutedRef.current;
      el.volume = eff;
    }
    const yt = ytPlayerRef.current;
    if (yt && ytReadyRef.current) {
      try {
        if (mutedRef.current || eff <= 0) {
          yt.mute();
        } else {
          yt.unMute();
          yt.setVolume(Math.round(eff * 100));
        }
      } catch {
        // Player not yet ready
      }
    }
  }, [getEffectiveVolume]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    indexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    volumeRef.current = volume;
    applyEffectiveVolume();
  }, [applyEffectiveVolume, volume]);

  useEffect(() => {
    mutedRef.current = isMuted;
    applyEffectiveVolume();
  }, [applyEffectiveVolume, isMuted]);

  useEffect(() => {
    duckRef.current = duckAudio;
    applyEffectiveVolume();
  }, [applyEffectiveVolume, duckAudio]);

  const stopYtPolling = useCallback(() => {
    if (ytPollRef.current !== null) {
      window.clearInterval(ytPollRef.current);
      ytPollRef.current = null;
    }
  }, []);

  const startYtPolling = useCallback(() => {
    stopYtPolling();
    ytPollRef.current = window.setInterval(() => {
      if (activeEngineRef.current !== 'youtube') return;
      const yt = ytPlayerRef.current;
      if (!yt || !ytReadyRef.current) return;
      try {
        const cur = yt.getCurrentTime();
        const dur = yt.getDuration();
        if (Number.isFinite(cur) && cur >= 0) setCurrentTime(cur);
        if (Number.isFinite(dur) && dur > 0) setDuration(dur);
      } catch {
        // Ignore transient state reads
      }
    }, 500);
  }, [stopYtPolling]);

  const stopAudioEngine = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
  }, []);

  const stopYtEngine = useCallback(() => {
    stopYtPolling();
    const yt = ytPlayerRef.current;
    if (yt && ytReadyRef.current) {
      try {
        yt.stopVideo();
      } catch {
        // Ignore
      }
    }
  }, [stopYtPolling]);

  const advanceToNext = useCallback(() => {
    const list = queueRef.current;
    if (list.length <= 1) {
      setIsPlaying(false);
      return;
    }
    const nextIdx = (indexRef.current + 1) % list.length;
    if (playTrackAtRef.current) {
      void playTrackAtRef.current(list, nextIdx);
    }
  }, []);

  const ensureAudio = useCallback(() => {
    if (audioRef.current) return audioRef.current;
    const el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', 'true');

    el.ontimeupdate = () => {
      if (activeEngineRef.current !== 'audio') return;
      setCurrentTime(el.currentTime || 0);
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };
    el.onplay = () => {
      if (activeEngineRef.current === 'audio') {
        skippedCountRef.current = 0;
        setIsPlaying(true);
      }
    };
    el.onpause = () => {
      if (activeEngineRef.current === 'audio') setIsPlaying(false);
    };
    el.onloadedmetadata = () => {
      if (activeEngineRef.current === 'audio' && Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };
    el.onerror = () => {
      if (activeEngineRef.current !== 'audio') return;
      setIsLoading(false);
      if (skippedCountRef.current < 3 && queueRef.current.length > 1) {
        skippedCountRef.current += 1;
        advanceToNext();
        return;
      }
      setIsPlaying(false);
      setError('Could not play this track.');
    };
    el.onended = () => {
      if (activeEngineRef.current !== 'audio') return;
      advanceToNext();
    };

    audioRef.current = el;
    applyEffectiveVolume();
    return el;
  }, [advanceToNext, applyEffectiveVolume]);

  const ensureYtHost = useCallback(() => {
    if (ytHostRef.current && document.body.contains(ytHostRef.current)) {
      return ytHostRef.current;
    }
    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.dataset.tokiYtHost = '1';
    host.style.position = 'fixed';
    host.style.width = '200px';
    host.style.height = '112px';
    host.style.bottom = '0';
    host.style.right = '0';
    host.style.opacity = '0.001';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '-1';
    host.style.overflow = 'hidden';
    document.body.appendChild(host);
    ytHostRef.current = host;
    return host;
  }, []);

  const ensureYouTubePlayer = useCallback(
    async (videoId: string): Promise<YTPlayerInstance> => {
      const YT = await loadYouTubeIframeApi();
      if (ytPlayerRef.current && ytReadyRef.current) {
        ytPlayerRef.current.loadVideoById(videoId);
        applyEffectiveVolume();
        ytPlayerRef.current.playVideo();
        return ytPlayerRef.current;
      }

      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }

      const host = ensureYtHost();
      const targetDiv = document.createElement('div');
      host.innerHTML = '';
      host.appendChild(targetDiv);

      return new Promise<YTPlayerInstance>((resolve) => {
        const player = new YT.Player(targetDiv, {
          width: 200,
          height: 112,
          videoId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
          },
          events: {
            onReady: (e) => {
              ytReadyRef.current = true;
              ytPlayerRef.current = e.target;
              applyEffectiveVolume();
              e.target.playVideo();
              startYtPolling();
              resolve(e.target);
            },
            onStateChange: (e) => {
              if (activeEngineRef.current !== 'youtube') return;
              // 0: ENDED, 1: PLAYING, 2: PAUSED, 3: BUFFERING
              if (e.data === 1) {
                skippedCountRef.current = 0;
                setIsLoading(false);
                setIsPlaying(true);
                setError(null);
                applyEffectiveVolume();
                startYtPolling();
              } else if (e.data === 2) {
                setIsPlaying(false);
                setIsLoading(false);
              } else if (e.data === 3) {
                setIsLoading(true);
              } else if (e.data === 0) {
                stopYtPolling();
                advanceToNext();
              }
            },
            onError: () => {
              if (activeEngineRef.current !== 'youtube') return;
              stopYtPolling();
              setIsLoading(false);
              // Auto-skip restricted/unembeddable tracks seamlessly
              if (skippedCountRef.current < 4 && queueRef.current.length > 1) {
                skippedCountRef.current += 1;
                advanceToNext();
                return;
              }
              setIsPlaying(false);
              setError('Track unavailable — try another song.');
            },
          },
        });
        ytPlayerRef.current = player;
      });
    },
    [advanceToNext, applyEffectiveVolume, ensureYtHost, startYtPolling, stopYtPolling]
  );

  useEffect(() => {
    return () => {
      stopYtPolling();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore
        }
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
      if (ytHostRef.current) {
        ytHostRef.current.remove();
        ytHostRef.current = null;
      }
    };
  }, [stopYtPolling]);

  const playTrackAt = useCallback(
    async (list: MusicTrack[], index: number) => {
      const target = list[index];
      if (!target) return false;

      setError(null);
      setCurrentTime(0);
      setDuration(target.durationSec || 0);
      setCurrentIndex(index);
      indexRef.current = index;
      setIsVisible(true);
      setIsLoading(true);

      if (target.youtubeVideoId) {
        stopAudioEngine();
        activeEngineRef.current = 'youtube';
        try {
          await ensureYouTubePlayer(target.youtubeVideoId);
          setIsPlaying(true);
          return true;
        } catch {
          setIsLoading(false);
          if (skippedCountRef.current < 3 && list.length > 1) {
            skippedCountRef.current += 1;
            const nextIdx = (index + 1) % list.length;
            return playTrackAt(list, nextIdx);
          }
          setIsPlaying(false);
          setError('Could not load YouTube player.');
          return false;
        }
      }

      stopYtEngine();
      activeEngineRef.current = 'audio';
      const el = ensureAudio();
      el.src = target.previewUrl;
      applyEffectiveVolume();
      try {
        await el.play();
        setIsPlaying(true);
        return true;
      } catch {
        setIsPlaying(false);
        setError('Tap Play to start audio.');
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [applyEffectiveVolume, ensureAudio, ensureYouTubePlayer, stopAudioEngine, stopYtEngine]
  );

  useEffect(() => {
    playTrackAtRef.current = playTrackAt;
  }, [playTrackAt]);

  const playQuery = useCallback(
    async (query: string): Promise<{ ok: boolean; track?: MusicTrack; error?: string }> => {
      setIsVisible(true);
      setIsLoading(true);
      setError(null);
      skippedCountRef.current = 0;
      try {
        const res = await fetch(`/api/music/search?q=${encodeURIComponent(query.trim())}`);
        const data = (await res.json().catch(() => ({}))) as {
          tracks?: MusicTrack[];
          message?: string;
        };
        const tracks = Array.isArray(data.tracks) ? data.tracks : [];
        if (tracks.length === 0) {
          setIsLoading(false);
          setIsPlaying(false);
          const msg = data.message || `No playable tracks found for "${query}".`;
          setError(msg);
          return { ok: false, error: msg };
        }
        queueRef.current = tracks;
        setQueue(tracks);
        await playTrackAt(tracks, 0);
        return { ok: true, track: tracks[0] };
      } catch {
        setIsLoading(false);
        setIsPlaying(false);
        const msg = 'Could not search music right now.';
        setError(msg);
        return { ok: false, error: msg };
      }
    },
    [playTrackAt]
  );

  const pause = useCallback(() => {
    if (activeEngineRef.current === 'youtube') {
      try {
        ytPlayerRef.current?.pauseVideo();
      } catch {
        // Ignore
      }
    } else {
      audioRef.current?.pause();
    }
    setIsPlaying(false);
  }, []);

  const resume = useCallback(async () => {
    if (!queueRef.current[indexRef.current]) return false;
    setError(null);
    applyEffectiveVolume();
    if (activeEngineRef.current === 'youtube') {
      try {
        ytPlayerRef.current?.playVideo();
        setIsPlaying(true);
        startYtPolling();
        return true;
      } catch {
        setError('Tap Play to resume.');
        return false;
      }
    }
    const el = audioRef.current;
    if (!el) return false;
    try {
      await el.play();
      setIsPlaying(true);
      return true;
    } catch {
      setError('Tap Play to resume.');
      return false;
    }
  }, [applyEffectiveVolume, startYtPolling]);

  const togglePlayPause = useCallback(() => {
    if (isPlaying) {
      pause();
    } else {
      void resume();
    }
  }, [isPlaying, pause, resume]);

  const next = useCallback(async () => {
    const list = queueRef.current;
    if (list.length === 0) return null;
    skippedCountRef.current = 0;
    const nextIdx = (indexRef.current + 1) % list.length;
    await playTrackAt(list, nextIdx);
    return list[nextIdx] ?? null;
  }, [playTrackAt]);

  const previous = useCallback(async () => {
    const list = queueRef.current;
    if (list.length === 0) return null;
    skippedCountRef.current = 0;
    const prevIdx = (indexRef.current - 1 + list.length) % list.length;
    await playTrackAt(list, prevIdx);
    return list[prevIdx] ?? null;
  }, [playTrackAt]);

  const seek = useCallback((seconds: number) => {
    if (!Number.isFinite(seconds)) return;
    if (activeEngineRef.current === 'youtube') {
      const yt = ytPlayerRef.current;
      if (!yt || !ytReadyRef.current) return;
      try {
        const dur = yt.getDuration() || duration;
        const clamped = Math.max(0, Math.min(dur || 9999, seconds));
        yt.seekTo(clamped, true);
        setCurrentTime(clamped);
      } catch {
        // Ignore
      }
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(el.duration || duration || 30, seconds));
    setCurrentTime(el.currentTime);
  }, [duration]);

  const stop = useCallback(() => {
    stopAudioEngine();
    stopYtEngine();
    activeEngineRef.current = null;
    setIsPlaying(false);
    setCurrentTime(0);
    setIsVisible(false);
    setError(null);
  }, [stopAudioEngine, stopYtEngine]);

  return {
    queue,
    currentIndex,
    currentTrack,
    isPlaying,
    isLoading,
    isVisible,
    currentTime,
    duration,
    error,
    playQuery,
    pause,
    resume,
    togglePlayPause,
    next,
    previous,
    seek,
    stop,
  };
}
