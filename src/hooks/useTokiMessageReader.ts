import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoicePersona } from '../types/toki';
import {
  base64ToUint8Array,
  pauseBrowserTts,
  resumeBrowserTts,
  speakWithBrowserTts,
  stopBrowserTts,
} from '../utils/audio';
import { sanitizeTextForSpeech } from '../utils/speechText';

export interface ReadableMessage {
  messageId: string;
  text: string;
}

export type ReaderPlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused';

interface UseTokiMessageReaderOptions {
  voicePersona: VoicePersona;
  playbackSpeed: number;
  preferBrowserTts: boolean;
  isMuted: boolean;
  volume?: number;
  isAssistantBusy: boolean;
}

interface CachedClip {
  audioBase64: string;
  mimeType: string;
}

export function useTokiMessageReader({
  voicePersona,
  playbackSpeed,
  preferBrowserTts,
  isMuted,
  volume = 1,
  isAssistantBusy,
}: UseTokiMessageReaderOptions) {
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [status, setStatus] = useState<ReaderPlaybackStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [engine, setEngine] = useState<'none' | 'toki-tts' | 'browser'>('none');
  const [notice, setNotice] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const cacheRef = useRef<Map<string, CachedClip>>(new Map());
  const runIdRef = useRef(0);
  const browserActiveRef = useRef(false);
  const queueRef = useRef<ReadableMessage[]>([]);
  const progressTimerRef = useRef<number | null>(null);
  const quotaFallbackRef = useRef(false);

  const voicePersonaRef = useRef(voicePersona);
  const speedRef = useRef(playbackSpeed);
  const preferBrowserRef = useRef(preferBrowserTts);
  const mutedRef = useRef(isMuted);
  const volumeRef = useRef(Math.max(0, Math.min(1, volume)));
  const assistantBusyRef = useRef(isAssistantBusy);
  const statusRef = useRef(status);
  const activeIdRef = useRef(activeMessageId);

  useEffect(() => {
    voicePersonaRef.current = voicePersona;
  }, [voicePersona]);

  useEffect(() => {
    speedRef.current = playbackSpeed;
    if (audioRef.current) {
      audioRef.current.playbackRate = Math.max(0.75, Math.min(1.5, playbackSpeed));
    }
  }, [playbackSpeed]);

  useEffect(() => {
    preferBrowserRef.current = preferBrowserTts;
  }, [preferBrowserTts]);

  useEffect(() => {
    mutedRef.current = isMuted;
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
    if (isMuted && browserActiveRef.current) {
      stopBrowserTts();
      browserActiveRef.current = false;
      setStatus('idle');
      setActiveMessageId(null);
      setProgress(0);
    }
  }, [isMuted]);

  useEffect(() => {
    const safeVol = Math.max(0, Math.min(1, volume));
    volumeRef.current = safeVol;
    if (audioRef.current) {
      audioRef.current.volume = safeVol;
    }
  }, [volume]);

  useEffect(() => {
    assistantBusyRef.current = isAssistantBusy;
  }, [isAssistantBusy]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    activeIdRef.current = activeMessageId;
  }, [activeMessageId]);

  const clearTimers = useCallback(() => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const releaseCurrentAudio = useCallback(() => {
    clearTimers();
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (browserActiveRef.current) {
      stopBrowserTts();
      browserActiveRef.current = false;
    }
  }, [clearTimers]);

  const stop = useCallback(() => {
    runIdRef.current += 1;
    queueRef.current = [];
    releaseCurrentAudio();
    setStatus('idle');
    setActiveMessageId(null);
    setProgress(0);
    setEngine('none');
  }, [releaseCurrentAudio]);

  const playSingleRef = useRef<(msg: ReadableMessage, isAuto: boolean) => Promise<void>>(
    async () => {}
  );

  const advanceQueue = useCallback((runId: number) => {
    if (runIdRef.current !== runId) return;
    if (assistantBusyRef.current || mutedRef.current) {
      queueRef.current = [];
      setStatus('idle');
      setActiveMessageId(null);
      setProgress(0);
      setEngine('none');
      return;
    }
    const next = queueRef.current.shift();
    if (next) {
      void playSingleRef.current(next, true);
    } else {
      setStatus('idle');
      setActiveMessageId(null);
      setProgress(0);
      setEngine('none');
    }
  }, []);

  const startBrowserFallback = useCallback(
    (msg: ReadableMessage, cleanText: string, runId: number, fallbackNotice?: string) => {
      if (runIdRef.current !== runId) return;
      if (assistantBusyRef.current) {
        queueRef.current = [];
        setStatus('idle');
        setActiveMessageId(null);
        setNotice('Toki AI assistant is active. Tap Play once it finishes.');
        return;
      }

      releaseCurrentAudio();
      browserActiveRef.current = true;
      setEngine('browser');
      setActiveMessageId(msg.messageId);
      setStatus('playing');
      setProgress(0);
      if (fallbackNotice) {
        setNotice(fallbackNotice);
      }

      const estimatedMs = Math.max(1500, (cleanText.length / 12) * (1000 / Math.max(0.75, speedRef.current)));
      const startedAt = Date.now();
      progressTimerRef.current = window.setInterval(() => {
        if (runIdRef.current !== runId) return;
        const pct = Math.min(96, ((Date.now() - startedAt) / estimatedMs) * 100);
        setProgress(pct);
      }, 150);

      const started = speakWithBrowserTts(cleanText, {
        rate: speedRef.current,
        muted: mutedRef.current,
        volume: volumeRef.current,
        onEnd: () => {
          if (runIdRef.current !== runId) return;
          clearTimers();
          browserActiveRef.current = false;
          setProgress(100);
          advanceQueue(runId);
        },
        onError: () => {
          if (runIdRef.current !== runId) return;
          clearTimers();
          browserActiveRef.current = false;
          queueRef.current = [];
          setStatus('idle');
          setActiveMessageId(null);
          setProgress(0);
          setEngine('none');
          setNotice('Speech playback is unavailable on this browser.');
        },
      });

      if (!started && runIdRef.current === runId) {
        clearTimers();
        browserActiveRef.current = false;
        setStatus('idle');
        setActiveMessageId(null);
        setEngine('none');
      }
    },
    [advanceQueue, clearTimers, releaseCurrentAudio]
  );

  const playSingle = useCallback(
    async (msg: ReadableMessage, isAuto: boolean) => {
      if (assistantBusyRef.current) {
        queueRef.current = [];
        setNotice(
          isAuto
            ? 'Auto-read skipped while your Toki AI assistant is active.'
            : 'Your Toki AI assistant is currently speaking or listening. Try again once it finishes.'
        );
        return;
      }

      const cleanText = sanitizeTextForSpeech(msg.text);
      if (!cleanText) {
        if (isAuto) {
          advanceQueue(runIdRef.current);
        } else {
          setNotice('This message has no readable text.');
        }
        return;
      }

      const runId = isAuto ? runIdRef.current : (runIdRef.current += 1);
      releaseCurrentAudio();
      setNotice(null);
      setActiveMessageId(msg.messageId);
      setProgress(0);

      // Respect receiver's own browser-TTS preference or previous quota fallback
      if (preferBrowserRef.current || quotaFallbackRef.current) {
        startBrowserFallback(msg, cleanText, runId);
        return;
      }

      setStatus('loading');
      setEngine('toki-tts');

      try {
        const persona = voicePersonaRef.current;
        const cacheKey = `${persona}|${cleanText}`;
        let clip = cacheRef.current.get(cacheKey);

        if (!clip) {
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), 15000);
          let res: Response;
          try {
            res = await fetch('/api/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                text: cleanText,
                voice: persona,
                style: 'banter',
              }),
            });
          } finally {
            window.clearTimeout(timeoutId);
          }
          if (runIdRef.current !== runId) return;

          if (!res.ok) {
            const body = (await res.json().catch(() => ({}))) as { errorCode?: string };
            if (body.errorCode === 'QUOTA_EXCEEDED' || res.status === 429) {
              quotaFallbackRef.current = true;
            }
            startBrowserFallback(
              msg,
              cleanText,
              runId,
              `Using your browser voice as fallback for Toki (${persona}).`
            );
            return;
          }

          const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
          if (!data.audioBase64) {
            throw new Error('Empty TTS audio');
          }
          clip = {
            audioBase64: data.audioBase64,
            mimeType: data.mimeType || 'audio/wav',
          };
          if (cacheRef.current.size >= 40) {
            const oldest = cacheRef.current.keys().next().value;
            if (oldest) cacheRef.current.delete(oldest);
          }
          cacheRef.current.set(cacheKey, clip);
        }

        if (runIdRef.current !== runId) return;
        if (assistantBusyRef.current) {
          queueRef.current = [];
          setStatus('idle');
          setActiveMessageId(null);
          setNotice('Toki AI assistant became active; message playback paused.');
          return;
        }

        const bytes = base64ToUint8Array(clip.audioBase64);
        const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
          type: clip.mimeType,
        });
        const url = URL.createObjectURL(blob);
        objectUrlRef.current = url;

        const el = new Audio(url);
        el.playbackRate = Math.max(0.75, Math.min(1.5, speedRef.current));
        el.muted = mutedRef.current;
        el.volume = volumeRef.current;

        el.ontimeupdate = () => {
          if (runIdRef.current !== runId) return;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setProgress(Math.min(100, (el.currentTime / el.duration) * 100));
          }
        };
        el.onended = () => {
          if (runIdRef.current !== runId) return;
          setProgress(100);
          releaseCurrentAudio();
          advanceQueue(runId);
        };
        el.onerror = () => {
          if (runIdRef.current !== runId) return;
          startBrowserFallback(msg, cleanText, runId);
        };

        audioRef.current = el;
        await el.play();
        if (runIdRef.current !== runId) return;
        setStatus('playing');
      } catch {
        if (runIdRef.current !== runId) return;
        startBrowserFallback(msg, cleanText, runId);
      }
    },
    [advanceQueue, releaseCurrentAudio, startBrowserFallback]
  );

  useEffect(() => {
    playSingleRef.current = playSingle;
  }, [playSingle]);

  const pause = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    if (audioRef.current) {
      audioRef.current.pause();
      setStatus('paused');
    } else if (browserActiveRef.current) {
      pauseBrowserTts();
      clearTimers();
      setStatus('paused');
    }
  }, [clearTimers]);

  const resume = useCallback(async () => {
    if (statusRef.current !== 'paused') return;
    if (assistantBusyRef.current) {
      setNotice('Your Toki AI assistant is active. Try resuming once it finishes.');
      return;
    }
    if (audioRef.current) {
      audioRef.current.playbackRate = Math.max(0.75, Math.min(1.5, speedRef.current));
      try {
        await audioRef.current.play();
        setStatus('playing');
      } catch {
        setNotice('Tap Play again to resume audio playback.');
      }
    } else if (browserActiveRef.current) {
      resumeBrowserTts();
      setStatus('playing');
    }
  }, []);

  const toggleMessage = useCallback(
    (msg: ReadableMessage) => {
      if (activeIdRef.current === msg.messageId) {
        if (statusRef.current === 'playing') {
          pause();
          return;
        }
        if (statusRef.current === 'paused') {
          void resume();
          return;
        }
      }
      queueRef.current = [];
      void playSingle(msg, false);
    },
    [pause, playSingle, resume]
  );

  const replayMessage = useCallback(
    (msg: ReadableMessage) => {
      queueRef.current = [];
      void playSingle(msg, false);
    },
    [playSingle]
  );

  const enqueueAutoRead = useCallback(
    (incoming: ReadableMessage[]) => {
      const cleanList = incoming.filter((m) => sanitizeTextForSpeech(m.text).length > 0);
      if (cleanList.length === 0) return;
      if (assistantBusyRef.current || mutedRef.current) {
        if (assistantBusyRef.current) {
          setNotice('Auto-read paused while your Toki AI assistant is active.');
        }
        return;
      }

      if (statusRef.current === 'idle') {
        const [first, ...rest] = cleanList;
        runIdRef.current += 1;
        queueRef.current = rest;
        void playSingle(first, true);
      } else {
        // Append without interrupting currently playing message
        const existingIds = new Set(queueRef.current.map((q) => q.messageId));
        for (const item of cleanList) {
          if (item.messageId !== activeIdRef.current && !existingIds.has(item.messageId)) {
            queueRef.current.push(item);
          }
        }
      }
    },
    [playSingle]
  );

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      queueRef.current = [];
      releaseCurrentAudio();
    };
  }, [releaseCurrentAudio]);

  return {
    activeMessageId,
    status,
    progress,
    engine,
    notice,
    clearNotice: () => setNotice(null),
    toggleMessage,
    replayMessage,
    pause,
    resume,
    stop,
    enqueueAutoRead,
  };
}
