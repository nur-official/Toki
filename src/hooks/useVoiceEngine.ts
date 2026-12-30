import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentMode,
  DetectedIntent,
  TokiError,
  MicPermissionState,
  NewsArticle,
  NewsBriefingPlaybackState,
  ServerHealth,
  TranscriptMessage,
  UserPreferences,
  VoicePersona,
  WebSearchResult,
} from '../types/toki';
import {
  LivePcmPlayer,
  computeRmsLevel,
  float32ToPcm16Base64,
  pauseBrowserTts,
  playStatusChime,
  resumeBrowserTts,
  speakWithBrowserTts,
  stopBrowserTts,
} from '../utils/audio';
import {
  buildNewsItemSpeechText,
  estimateReadingDurationMs,
  sanitizeTextForSpeech,
} from '../utils/speechText';
import {
  isWakePhrase,
  parseVoiceCommand,
  pickRandomPersona,
  type VoiceCommand,
} from '../utils/voiceCommands';

const INITIAL_BRIEFING_STATE: NewsBriefingPlaybackState = {
  status: 'idle',
  items: [],
  currentIndex: -1,
  currentArticleId: null,
  currentHeadline: null,
  currentSourceName: null,
  activeTtsEngine: 'none',
  fallbackUsed: false,
};

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatNowTime(): string {
  try {
    return new Intl.DateTimeFormat('bn-BD', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Dhaka',
    }).format(new Date());
  } catch {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

function mapApiError(status: number, body?: { errorCode?: string; message?: string }): TokiError {
  if (body?.errorCode === 'MISSING_KEY') {
    return { code: 'MISSING_KEY', message: body.message || 'সার্ভারে API key পাওয়া যায়নি।', retryable: false };
  }
  if (body?.errorCode === 'QUOTA_EXCEEDED' || status === 429) {
    return {
      code: body?.errorCode === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'QUOTA_EXCEEDED',
      message: body?.message || 'API লিমিট শেষ হয়েছে। একটু পর আবার চেষ্টা করো।',
      retryable: true,
    };
  }
  return {
    code: 'SERVICE_UNAVAILABLE',
    message: body?.message || 'AI সার্ভিস এই মুহূর্তে পাওয়া যাচ্ছে না। একটু পর চেষ্টা করো।',
    retryable: true,
  };
}

interface UseVoiceEngineOptions {
  mode: AgentMode;
  preferences: UserPreferences;
  health: ServerHealth | null;
  startInStandby?: boolean;
  onDetectedIntent?: (intent: DetectedIntent, newsUpdated?: boolean) => void;
  onChangeVoicePersona?: (persona: VoicePersona) => void;
  onVoiceCommand?: (cmd: VoiceCommand, rawText: string) => boolean | void;
  onInterceptUtterance?: (rawText: string) => boolean;
  onLiveWebSearchResult?: (result: WebSearchResult) => void;
  onLiveSendFriendMessage?: (payload: {
    callId: string;
    recipient: string;
    message?: string;
  }) => Promise<Record<string, unknown>>;
  onLiveAppControlTool?: (payload: {
    callId: string;
    tool: 'control_music' | 'control_sound' | 'control_app';
    args: Record<string, unknown>;
  }) => Promise<Record<string, unknown>>;
}

export function useVoiceEngine({
  mode,
  preferences,
  health,
  startInStandby = false,
  onDetectedIntent,
  onChangeVoicePersona,
  onVoiceCommand,
  onInterceptUtterance,
  onLiveWebSearchResult,
  onLiveSendFriendMessage,
  onLiveAppControlTool,
}: UseVoiceEngineOptions) {
  const [voiceState, setVoiceState] = useState<
    'idle' | 'connecting' | 'listening' | 'processing' | 'speaking' | 'error'
  >('idle');
  const [activeEngine, setActiveEngine] = useState<'none' | 'gemini-live' | 'hybrid'>('none');
  const [liveConnected, setLiveConnected] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');
  const [isMuted, setIsMuted] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [lastIntent, setLastIntent] = useState<DetectedIntent | null>(null);
  const [error, setError] = useState<TokiError | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [briefing, setBriefing] = useState<NewsBriefingPlaybackState>(INITIAL_BRIEFING_STATE);
  const [audioLevel, setAudioLevel] = useState(0);
  const [waveformBins, setWaveformBins] = useState<number[]>(() => new Array(28).fill(0));
  const [isStandby, setIsStandby] = useState(startInStandby);
  const [wakeWordListening, setWakeWordListening] = useState(false);
  const [voiceHistoryCount, setVoiceHistoryCount] = useState(0);
  const wakeWordSupported = Boolean(getSpeechRecognitionCtor());

  const modeRef = useRef(mode);
  const prefsRef = useRef(preferences);
  const mutedRef = useRef(isMuted);
  const messagesRef = useRef(messages);
  const onIntentRef = useRef(onDetectedIntent);
  const onChangeVoicePersonaRef = useRef(onChangeVoicePersona);
  const onVoiceCommandRef = useRef(onVoiceCommand);
  const onInterceptUtteranceRef = useRef(onInterceptUtterance);
  const onLiveWebSearchResultRef = useRef(onLiveWebSearchResult);
  const onLiveSendFriendMessageRef = useRef(onLiveSendFriendMessage);
  const onLiveAppControlToolRef = useRef(onLiveAppControlTool);
  const liveToolSearchedThisTurnRef = useRef(false);
  const liveToolMessagedThisTurnRef = useRef(false);
  const liveDropAudioThisTurnRef = useRef(false);
  const livePendingRecipientRef = useRef<string | null>(null);
  const voiceHistoryRef = useRef<VoicePersona[]>([]);
  const isStandbyRef = useRef(startInStandby);
  const keepAwakeRef = useRef(!startInStandby);
  const micPermissionRef = useRef<MicPermissionState>('prompt');
  const wakeRecognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wakeRestartTimerRef = useRef<number | null>(null);
  const wakeRestartAttemptsRef = useRef(0);
  const wakeManualStopRef = useRef(false);
  const liveReconnectTimerRef = useRef<number | null>(null);
  const liveReconnectAttemptsRef = useRef(0);
  const hybridRestartTimerRef = useRef<number | null>(null);
  const hybridRestartAttemptsRef = useRef(0);
  const startLiveVoiceRef = useRef<() => Promise<void>>(async () => {});
  const startHybridVoiceRef = useRef<() => Promise<void>>(async () => {});
  const resumeListeningIfAwakeRef = useRef<(delayMs?: number) => void>(() => {});
  const liveUserTranscriptBufRef = useRef('');
  const liveConnectedRef = useRef(false);
  const activeEngineRef = useRef<'none' | 'gemini-live' | 'hybrid'>('none');
  const voiceStateRef = useRef(voiceState);
  const healthRef = useRef(health);

  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const cancelRecorderUploadRef = useRef(false);
  const wavAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaElementSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const wavCtxRef = useRef<AudioContext | null>(null);
  const wavAnalyserRef = useRef<AnalyserNode | null>(null);
  const wavFreqRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const pcmPlayerRef = useRef<LivePcmPlayer | null>(null);
  const liveUserMsgIdRef = useRef<string | null>(null);
  const liveAssistantMsgIdRef = useRef<string | null>(null);
  const micLevelRef = useRef(0);
  const micBinsRef = useRef<number[]>(new Array(28).fill(0));
  const synthPulseRef = useRef(false);
  const meterTimerRef = useRef<number | null>(null);
  const fallbackAttemptedRef = useRef(false);
  const sessionStartRef = useRef<number | null>(null);
  const sessionTimerRef = useRef<number | null>(null);

  // Sequential news briefing queue refs
  const briefingRef = useRef<NewsBriefingPlaybackState>(INITIAL_BRIEFING_STATE);
  const briefingRunIdRef = useRef(0);
  const briefingGapTimerRef = useRef<number | null>(null);
  const briefingSilentTimerRef = useRef<number | null>(null);
  const briefingQuotaFallbackRef = useRef(false);
  const briefingBrowserActiveRef = useRef(false);
  const briefingPausedModeRef = useRef<'none' | 'audio' | 'browser' | 'silent'>('none');
  const briefingAudioCacheRef = useRef<Map<string, { audioBase64: string; mimeType: string }>>(
    new Map()
  );
  const playBriefingItemRef = useRef<(runId: number, index: number) => Promise<void>>(
    async () => {}
  );
  const lastLoggedBriefingKeyRef = useRef<string | null>(null);

  useEffect(() => {
    micPermissionRef.current = micPermission;
  }, [micPermission]);

  useEffect(() => {
    healthRef.current = health;
  }, [health]);

  useEffect(() => {
    briefingRef.current = briefing;
  }, [briefing]);

  useEffect(() => {
    modeRef.current = mode;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && liveConnectedRef.current) {
      wsRef.current.send(JSON.stringify({ type: 'setMode', mode }));
    }
  }, [mode]);

  useEffect(() => {
    prefsRef.current = preferences;
    const safeVol = Math.max(0, Math.min(1, preferences.volume ?? 1.0));
    pcmPlayerRef.current?.setVolume(safeVol);
    if (wavAudioRef.current) {
      wavAudioRef.current.volume = safeVol;
    }
  }, [preferences]);

  useEffect(() => {
    mutedRef.current = isMuted;
    pcmPlayerRef.current?.setMuted(isMuted);
    if (wavAudioRef.current) {
      wavAudioRef.current.muted = isMuted;
    }

    // Never stop transcripts or active sequential news briefing when muting.
    const activeBrief = briefingRef.current;
    const isBriefingRunning =
      activeBrief.status === 'playing' || activeBrief.status === 'loading';

    if (isMuted) {
      if (isBriefingRunning && briefingBrowserActiveRef.current) {
        stopBrowserTts();
        briefingBrowserActiveRef.current = false;
        synthPulseRef.current = false;
        const item = activeBrief.items[activeBrief.currentIndex];
        if (item) {
          const spoken = buildNewsItemSpeechText(
            item,
            activeBrief.currentIndex,
            activeBrief.items.length
          );
          const runId = briefingRunIdRef.current;
          const idx = activeBrief.currentIndex;
          if (briefingSilentTimerRef.current !== null) {
            window.clearTimeout(briefingSilentTimerRef.current);
          }
          briefingSilentTimerRef.current = window.setTimeout(() => {
            briefingSilentTimerRef.current = null;
            if (briefingRunIdRef.current !== runId) return;
            const nextIdx = idx + 1;
            if (nextIdx < activeBrief.items.length) {
              void playBriefingItemRef.current(runId, nextIdx);
            } else {
              briefingRef.current = INITIAL_BRIEFING_STATE;
              setBriefing(INITIAL_BRIEFING_STATE);
              setVoiceState('idle');
            }
          }, estimateReadingDurationMs(spoken, prefsRef.current.speechRate));
        }
      } else if (!isBriefingRunning) {
        stopBrowserTts();
        synthPulseRef.current = false;
      }
    } else if (isBriefingRunning && briefingSilentTimerRef.current !== null) {
      // Unmuted while silent timer was advancing a muted fallback briefing item: speak it aloud now
      window.clearTimeout(briefingSilentTimerRef.current);
      briefingSilentTimerRef.current = null;
      void playBriefingItemRef.current(briefingRunIdRef.current, activeBrief.currentIndex);
    }
  }, [isMuted]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    onIntentRef.current = onDetectedIntent;
  }, [onDetectedIntent]);

  useEffect(() => {
    onChangeVoicePersonaRef.current = onChangeVoicePersona;
  }, [onChangeVoicePersona]);

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  // Track elapsed Live session time cleanly
  useEffect(() => {
    if (liveConnected) {
      if (sessionStartRef.current === null) {
        sessionStartRef.current = Date.now();
      }
      setSessionSeconds(Math.floor((Date.now() - sessionStartRef.current) / 1000));
      sessionTimerRef.current = window.setInterval(() => {
        if (sessionStartRef.current !== null) {
          setSessionSeconds(Math.floor((Date.now() - sessionStartRef.current) / 1000));
        }
      }, 1000);
    } else {
      if (sessionTimerRef.current !== null) {
        window.clearInterval(sessionTimerRef.current);
        sessionTimerRef.current = null;
      }
      sessionStartRef.current = null;
      setSessionSeconds(0);
    }
    return () => {
      if (sessionTimerRef.current !== null) {
        window.clearInterval(sessionTimerRef.current);
        sessionTimerRef.current = null;
      }
    };
  }, [liveConnected]);

  // Monitor network connectivity and recover listening automatically when back online
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setError((prev) => (prev?.code === 'NETWORK_OFFLINE' ? null : prev));
      if (isStandbyRef.current && wakeWordSupported) {
        wakeManualStopRef.current = false;
        wakeRestartAttemptsRef.current = 0;
        startWakeWordListenerRef.current();
      } else if (keepAwakeRef.current && !isStandbyRef.current) {
        liveReconnectAttemptsRef.current = 0;
        hybridRestartAttemptsRef.current = 0;
        resumeListeningIfAwakeRef.current(250);
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      setError({
        code: 'NETWORK_OFFLINE',
        message: 'ইন্টারনেট সংযোগ বিচ্ছিন্ন হয়ে গেছে। সংযোগ ফিরলে আবার চেষ্টা করো।',
        retryable: true,
      });
      setVoiceState('error');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [wakeWordSupported]);

  // Probe microphone permission status cleanly
  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unavailable');
      return;
    }
    let mounted = true;
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (!mounted) return;
          setMicPermission(
            status.state === 'granted' || status.state === 'denied' ? status.state : 'prompt'
          );
          status.onchange = () => {
            if (!mounted) return;
            setMicPermission(
              status.state === 'granted' || status.state === 'denied' ? status.state : 'prompt'
            );
          };
        })
        .catch(() => {
          // Permissions API unavailable for microphone in some browsers
        });
    }
    return () => {
      mounted = false;
    };
  }, []);

  // Initialize Live PCM player
  useEffect(() => {
    const player = new LivePcmPlayer((speaking) => {
      if (activeEngineRef.current !== 'gemini-live') return;
      if (speaking) {
        setVoiceState('speaking');
      } else if (liveConnectedRef.current) {
        setVoiceState('listening');
      }
    });
    pcmPlayerRef.current = player;

    return () => {
      player.dispose();
      pcmPlayerRef.current = null;
    };
  }, []);

  // Unified audio metering loop for VoiceOrb & WaveformBar
  useEffect(() => {
    let lastLevel = -1;
    let wasZeroed = true;
    const ZERO_BINS = new Array(28).fill(0);

    const tick = () => {
      const state = voiceStateRef.current;
      let level = 0;
      let bins: number[] | null = null;

      if (state === 'listening') {
        level = micLevelRef.current;
        bins = micBinsRef.current;
      } else if (state === 'speaking') {
        if (activeEngineRef.current === 'gemini-live' && pcmPlayerRef.current) {
          level = pcmPlayerRef.current.getLevel();
          bins = pcmPlayerRef.current.getFrequencyBins(28);
        } else if (wavAnalyserRef.current && wavFreqRef.current) {
          wavAnalyserRef.current.getByteFrequencyData(wavFreqRef.current);
          let sum = 0;
          const step = Math.max(1, Math.floor(wavFreqRef.current.length / 28));
          bins = [];
          for (let i = 0; i < 28; i++) {
            const val = wavFreqRef.current[Math.min(wavFreqRef.current.length - 1, i * step)] / 255;
            bins.push(val);
            sum += val;
          }
          level = Math.min(1, (sum / 28) * 1.65);
        } else if (synthPulseRef.current) {
          const t = Date.now() / 120;
          level = 0.28 + Math.abs(Math.sin(t)) * 0.35;
          bins = Array.from({ length: 28 }, (_, i) =>
            Math.max(0.08, Math.abs(Math.sin(t + i * 0.42)) * 0.65)
          );
        }
      }

      if (bins !== null) {
        wasZeroed = false;
        if (Math.abs(level - lastLevel) > 0.004) {
          lastLevel = level;
          setAudioLevel(level);
        }
        setWaveformBins(bins);
      } else if (!wasZeroed) {
        wasZeroed = true;
        lastLevel = 0;
        setAudioLevel(0);
        setWaveformBins(ZERO_BINS);
      }

      meterTimerRef.current = window.requestAnimationFrame(tick);
    };

    meterTimerRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (meterTimerRef.current !== null) {
        window.cancelAnimationFrame(meterTimerRef.current);
      }
    };
  }, []);

  const disconnectMediaElementSource = useCallback(() => {
    if (mediaElementSourceRef.current) {
      try {
        mediaElementSourceRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      mediaElementSourceRef.current = null;
    }
  }, []);

  const clearBriefingTimers = useCallback(() => {
    if (briefingGapTimerRef.current !== null) {
      window.clearTimeout(briefingGapTimerRef.current);
      briefingGapTimerRef.current = null;
    }
    if (briefingSilentTimerRef.current !== null) {
      window.clearTimeout(briefingSilentTimerRef.current);
      briefingSilentTimerRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    clearBriefingTimers();
    briefingBrowserActiveRef.current = false;
    briefingPausedModeRef.current = 'none';
    pcmPlayerRef.current?.stop();
    if (wavAudioRef.current) {
      wavAudioRef.current.onplay = null;
      wavAudioRef.current.onended = null;
      wavAudioRef.current.onerror = null;
      wavAudioRef.current.pause();
      wavAudioRef.current.currentTime = 0;
      wavAudioRef.current = null;
    }
    disconnectMediaElementSource();
    stopBrowserTts();
    synthPulseRef.current = false;
    if (voiceStateRef.current === 'speaking') {
      setVoiceState(liveConnectedRef.current ? 'listening' : 'idle');
    }
  }, [clearBriefingTimers, disconnectMediaElementSource]);

  const stopNewsBriefing = useCallback(
    (nextStatus: 'idle' | 'stopped' = 'stopped') => {
      briefingRunIdRef.current += 1;
      clearBriefingTimers();
      briefingQuotaFallbackRef.current = false;
      briefingBrowserActiveRef.current = false;
      briefingPausedModeRef.current = 'none';
      lastLoggedBriefingKeyRef.current = null;
      stopPlayback();
      const next: NewsBriefingPlaybackState = {
        ...INITIAL_BRIEFING_STATE,
        status: nextStatus,
      };
      briefingRef.current = next;
      setBriefing(next);
      if (voiceStateRef.current === 'speaking' || voiceStateRef.current === 'processing') {
        setVoiceState(liveConnectedRef.current ? 'listening' : 'idle');
      }
    },
    [clearBriefingTimers, stopPlayback]
  );

  const interruptPlayback = useCallback(() => {
    const hadBriefing =
      briefingRef.current.status === 'playing' ||
      briefingRef.current.status === 'loading' ||
      briefingRef.current.status === 'paused';
    if (hadBriefing) {
      stopNewsBriefing('stopped');
    } else {
      stopPlayback();
    }
    liveAssistantMsgIdRef.current = null;
    if (liveConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'interrupt' }));
      } catch {
        // Ignore send errors if socket is closing
      }
      setVoiceState('listening');
    }
  }, [stopNewsBriefing, stopPlayback]);

  const stopMicCapture = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (inputCtxRef.current && inputCtxRef.current.state !== 'closed') {
      void inputCtxRef.current.close();
    }
    inputCtxRef.current = null;

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    micLevelRef.current = 0;
    micBinsRef.current = new Array(28).fill(0);
  }, []);

  const disconnectLive = useCallback(() => {
    const existing = wsRef.current;
    wsRef.current = null;
    if (existing) {
      try {
        existing.onmessage = null;
        existing.onerror = null;
        existing.onclose = null;
        if (existing.readyState === WebSocket.OPEN) {
          existing.send(JSON.stringify({ type: 'close' }));
        }
        existing.close();
      } catch {
        // Ignore teardown errors
      }
    }
    liveConnectedRef.current = false;
    setLiveConnected(false);
    liveUserMsgIdRef.current = null;
    liveAssistantMsgIdRef.current = null;
  }, []);

  const stopHybridCapture = useCallback((cancelUpload = true) => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current) {
      cancelRecorderUploadRef.current = cancelUpload;
      if (mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      if (cancelUpload) {
        recordedChunksRef.current = [];
      }
      mediaRecorderRef.current = null;
    }
  }, []);

  const clearRecoveryTimers = useCallback(() => {
    if (liveReconnectTimerRef.current !== null) {
      window.clearTimeout(liveReconnectTimerRef.current);
      liveReconnectTimerRef.current = null;
    }
    if (hybridRestartTimerRef.current !== null) {
      window.clearTimeout(hybridRestartTimerRef.current);
      hybridRestartTimerRef.current = null;
    }
  }, []);

  const scheduleHybridRestart = useCallback((baseDelayMs?: number) => {
    if (!keepAwakeRef.current || isStandbyRef.current) return;
    if (!navigator.onLine || micPermissionRef.current === 'denied') return;
    if (hybridRestartTimerRef.current !== null) return;
    const bStatus = briefingRef.current.status;
    if (bStatus === 'playing' || bStatus === 'loading' || bStatus === 'paused') return;

    const attempt = hybridRestartAttemptsRef.current;
    const delay =
      baseDelayMs ?? Math.min(6000, Math.round(220 * Math.pow(1.65, Math.min(attempt, 6))));
    hybridRestartAttemptsRef.current = Math.min(attempt + 1, 8);

    hybridRestartTimerRef.current = window.setTimeout(() => {
      hybridRestartTimerRef.current = null;
      if (!keepAwakeRef.current || isStandbyRef.current) return;
      if (!navigator.onLine || micPermissionRef.current === 'denied') return;
      if (liveConnectedRef.current || wsRef.current) return;
      if (recognitionRef.current || mediaRecorderRef.current) return;
      const curBrief = briefingRef.current.status;
      if (curBrief === 'playing' || curBrief === 'loading' || curBrief === 'paused') return;
      if (voiceStateRef.current === 'speaking' || voiceStateRef.current === 'processing') return;
      void startHybridVoiceRef.current();
    }, delay);
  }, []);

  const scheduleLiveReconnect = useCallback(
    (baseDelayMs?: number) => {
      if (!keepAwakeRef.current || isStandbyRef.current) return;
      if (!navigator.onLine || micPermissionRef.current === 'denied') return;
      if (liveReconnectTimerRef.current !== null) return;
      const bStatus = briefingRef.current.status;
      if (bStatus === 'playing' || bStatus === 'loading' || bStatus === 'paused') return;

      const attempt = liveReconnectAttemptsRef.current;
      // In auto mode, if Live repeatedly fails, seamlessly switch to continuous hybrid listening so Toki never goes deaf
      if (attempt >= 2 && prefsRef.current.voiceEngine === 'auto') {
        scheduleHybridRestart(350);
        return;
      }

      const delay =
        baseDelayMs ?? Math.min(8000, Math.round(450 * Math.pow(1.75, Math.min(attempt, 5))));
      liveReconnectAttemptsRef.current = Math.min(attempt + 1, 8);

      liveReconnectTimerRef.current = window.setTimeout(() => {
        liveReconnectTimerRef.current = null;
        if (!keepAwakeRef.current || isStandbyRef.current) return;
        if (!navigator.onLine || micPermissionRef.current === 'denied') return;
        const curBrief = briefingRef.current.status;
        if (curBrief === 'playing' || curBrief === 'loading' || curBrief === 'paused') return;
        if (voiceStateRef.current === 'speaking' || voiceStateRef.current === 'processing') return;
        void startLiveVoiceRef.current();
      }, delay);
    },
    [scheduleHybridRestart]
  );

  const resumeListeningIfAwake = useCallback(
    (delayMs = 180) => {
      if (isStandbyRef.current) {
        if (wakeWordSupported && !wakeRecognitionRef.current && micPermissionRef.current !== 'denied') {
          startWakeWordListenerRef.current();
        }
        return;
      }
      if (!keepAwakeRef.current) return;
      if (!navigator.onLine || micPermissionRef.current === 'denied') return;
      const bStatus = briefingRef.current.status;
      if (bStatus === 'playing' || bStatus === 'loading' || bStatus === 'paused') return;

      if (inputCtxRef.current && inputCtxRef.current.state === 'suspended') {
        void inputCtxRef.current.resume().catch(() => {});
      }

      if (liveConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        if (voiceStateRef.current !== 'speaking') {
          setVoiceState('listening');
        }
        return;
      }

      if (recognitionRef.current || mediaRecorderRef.current) return;
      if (voiceStateRef.current === 'speaking' || voiceStateRef.current === 'processing') return;

      const wantLive =
        prefsRef.current.voiceEngine === 'live' ||
        (prefsRef.current.voiceEngine === 'auto' && Boolean(healthRef.current?.liveSupported));

      if (wantLive) {
        scheduleLiveReconnect(delayMs);
      } else {
        scheduleHybridRestart(delayMs);
      }
    },
    [scheduleHybridRestart, scheduleLiveReconnect, wakeWordSupported]
  );

  useEffect(() => {
    resumeListeningIfAwakeRef.current = resumeListeningIfAwake;
  }, [resumeListeningIfAwake]);

  const stopWakeWordListener = useCallback(() => {
    wakeManualStopRef.current = true;
    if (wakeRestartTimerRef.current !== null) {
      window.clearTimeout(wakeRestartTimerRef.current);
      wakeRestartTimerRef.current = null;
    }
    if (wakeRecognitionRef.current) {
      try {
        wakeRecognitionRef.current.onresult = null;
        wakeRecognitionRef.current.onerror = null;
        wakeRecognitionRef.current.onend = null;
        wakeRecognitionRef.current.abort();
      } catch {
        // Ignore abort race
      }
      wakeRecognitionRef.current = null;
    }
    setWakeWordListening(false);
  }, []);

  const stopAll = useCallback(() => {
    keepAwakeRef.current = false;
    clearRecoveryTimers();
    stopWakeWordListener();
    isStandbyRef.current = false;
    setIsStandby(false);
    briefingRunIdRef.current += 1;
    clearBriefingTimers();
    briefingBrowserActiveRef.current = false;
    briefingPausedModeRef.current = 'none';
    lastLoggedBriefingKeyRef.current = null;
    briefingRef.current = INITIAL_BRIEFING_STATE;
    setBriefing(INITIAL_BRIEFING_STATE);
    stopHybridCapture(true);
    disconnectLive();
    stopMicCapture();
    stopPlayback();
    setLiveTranscript('');
    liveUserTranscriptBufRef.current = '';
    activeEngineRef.current = 'none';
    setActiveEngine('none');
    setVoiceState('idle');
  }, [
    clearBriefingTimers,
    clearRecoveryTimers,
    disconnectLive,
    stopHybridCapture,
    stopMicCapture,
    stopPlayback,
    stopWakeWordListener,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAll();
      if (wavCtxRef.current && wavCtxRef.current.state !== 'closed') {
        void wavCtxRef.current.close();
        wavCtxRef.current = null;
      }
      wavAnalyserRef.current = null;
      wavFreqRef.current = null;
    };
  }, [stopAll]);

  const fetchNewsTtsAudio = useCallback(
    async (
      article: NewsArticle,
      spokenText: string
    ): Promise<{ audioBase64: string; mimeType: string; quotaLimited?: boolean } | null> => {
      const prefs = prefsRef.current;
      const cacheKey = `${article.id}|${prefs.voicePersona}`;
      const cached = briefingAudioCacheRef.current.get(cacheKey);
      if (cached) return cached;

      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: spokenText.slice(0, 1900),
          voice: prefs.voicePersona,
          style: 'news',
        }),
      });

      if (res.status === 429) {
        return { audioBase64: '', mimeType: 'audio/wav', quotaLimited: true };
      }

      if (!res.ok) return null;

      const data = (await res.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
      };
      if (!data.audioBase64) return null;

      const entry = {
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || 'audio/wav',
      };
      // Keep client briefing cache bounded
      if (briefingAudioCacheRef.current.size >= 24) {
        const oldest = briefingAudioCacheRef.current.keys().next().value;
        if (oldest) briefingAudioCacheRef.current.delete(oldest);
      }
      briefingAudioCacheRef.current.set(cacheKey, entry);
      return entry;
    },
    []
  );

  const attachWavAnalyser = useCallback(
    async (audio: HTMLAudioElement) => {
      try {
        if (!wavCtxRef.current || wavCtxRef.current.state === 'closed') {
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          wavCtxRef.current = new AudioCtx();
          wavAnalyserRef.current = wavCtxRef.current.createAnalyser();
          wavAnalyserRef.current.fftSize = 128;
          wavFreqRef.current = new Uint8Array(
            new ArrayBuffer(wavAnalyserRef.current.frequencyBinCount)
          );
        }
        if (wavCtxRef.current.state === 'suspended') {
          await wavCtxRef.current.resume();
        }
        if (wavCtxRef.current.state !== 'running') {
          synthPulseRef.current = true;
          return;
        }
        disconnectMediaElementSource();
        const src = wavCtxRef.current.createMediaElementSource(audio);
        mediaElementSourceRef.current = src;
        src.connect(wavAnalyserRef.current!);
        wavAnalyserRef.current!.connect(wavCtxRef.current.destination);
      } catch {
        synthPulseRef.current = true;
      }
    },
    [disconnectMediaElementSource]
  );

  const playBriefingItem = useCallback(
    async (runId: number, index: number) => {
      if (briefingRunIdRef.current !== runId) return;
      const items = briefingRef.current.items;
      if (index < 0 || index >= items.length) {
        briefingRunIdRef.current += 1;
        clearBriefingTimers();
        briefingBrowserActiveRef.current = false;
        briefingPausedModeRef.current = 'none';
        lastLoggedBriefingKeyRef.current = null;
        briefingRef.current = INITIAL_BRIEFING_STATE;
        setBriefing(INITIAL_BRIEFING_STATE);
        setVoiceState(liveConnectedRef.current ? 'listening' : 'idle');
        if (keepAwakeRef.current && !isStandbyRef.current) {
          resumeListeningIfAwakeRef.current(250);
        }
        return;
      }

      const article = items[index];
      const spokenText = buildNewsItemSpeechText(article, index, items.length);
      if (!spokenText) {
        void playBriefingItemRef.current(runId, index + 1);
        return;
      }

      // Guarantee strictly ONE voice (Toki AI) — never overlap live, mic, or browser TTS
      stopBrowserTts();
      disconnectLive();
      stopPlayback();

      // Update active headline immediately so UI & transcript stay synchronized even while muted
      const nextState: NewsBriefingPlaybackState = {
        ...briefingRef.current,
        status: 'loading',
        currentIndex: index,
        currentArticleId: article.id,
        currentHeadline: sanitizeTextForSpeech(article.title) || article.title,
        currentSourceName: article.sourceName,
      };
      briefingRef.current = nextState;
      setBriefing(nextState);

      // Append concise sanitized news turn to transcript once per briefing item
      const logKey = `${runId}:${article.id}`;
      if (lastLoggedBriefingKeyRef.current !== logKey) {
        lastLoggedBriefingKeyRef.current = logKey;
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('nb'),
            role: 'assistant',
            text: spokenText,
            intent: 'news',
            engine: 'hybrid',
            timestamp: formatNowTime(),
          },
        ]);
      }

      const advanceAfterPause = () => {
        if (briefingRunIdRef.current !== runId) return;
        const nextIndex = index + 1;
        if (nextIndex >= items.length) {
          briefingRunIdRef.current += 1;
          briefingBrowserActiveRef.current = false;
          briefingPausedModeRef.current = 'none';
          lastLoggedBriefingKeyRef.current = null;
          briefingRef.current = INITIAL_BRIEFING_STATE;
          setBriefing(INITIAL_BRIEFING_STATE);
          setVoiceState(liveConnectedRef.current ? 'listening' : 'idle');
          if (keepAwakeRef.current && !isStandbyRef.current) {
            resumeListeningIfAwakeRef.current(250);
          }
          return;
        }
        briefingGapTimerRef.current = window.setTimeout(() => {
          briefingGapTimerRef.current = null;
          if (briefingRunIdRef.current !== runId) return;
          void playBriefingItemRef.current(runId, nextIndex);
        }, 380);
      };

      const runSilentProgression = (usedFallbackEngine: boolean) => {
        if (briefingRunIdRef.current !== runId) return;
        briefingPausedModeRef.current = 'silent';
        const playingSilent: NewsBriefingPlaybackState = {
          ...briefingRef.current,
          status: 'playing',
          activeTtsEngine: usedFallbackEngine ? 'browser-fallback' : 'gemini-tts',
          fallbackUsed: briefingRef.current.fallbackUsed || usedFallbackEngine,
        };
        briefingRef.current = playingSilent;
        setBriefing(playingSilent);
        setVoiceState('speaking');
        synthPulseRef.current = false;

        briefingSilentTimerRef.current = window.setTimeout(() => {
          briefingSilentTimerRef.current = null;
          advanceAfterPause();
        }, estimateReadingDurationMs(spokenText, prefsRef.current.speechRate));
      };

      const runBrowserFallbackForItem = () => {
        if (briefingRunIdRef.current !== runId) return;

        // If user muted during fallback mode, keep advancing transcript & headlines silently
        if (mutedRef.current) {
          runSilentProgression(true);
          return;
        }

        briefingBrowserActiveRef.current = true;
        briefingPausedModeRef.current = 'browser';
        const fbState: NewsBriefingPlaybackState = {
          ...briefingRef.current,
          status: 'playing',
          activeTtsEngine: 'browser-fallback',
          fallbackUsed: true,
        };
        briefingRef.current = fbState;
        setBriefing(fbState);
        synthPulseRef.current = true;
        setVoiceState('speaking');

        const started = speakWithBrowserTts(spokenText, {
          rate: prefsRef.current.speechRate,
          muted: mutedRef.current,
          volume: prefsRef.current.volume,
          onStart: () => {
            if (briefingRunIdRef.current !== runId) return;
            synthPulseRef.current = true;
            setVoiceState('speaking');
          },
          onEnd: () => {
            if (briefingRunIdRef.current !== runId) return;
            briefingBrowserActiveRef.current = false;
            synthPulseRef.current = false;
            advanceAfterPause();
          },
          onError: () => {
            if (briefingRunIdRef.current !== runId) return;
            briefingBrowserActiveRef.current = false;
            synthPulseRef.current = false;
            // Even if speech synthesis fails in this browser, keep transcript readable & advance
            setError({
              code: 'AUDIO_PLAYBACK_FAILED',
              message: 'অডিও চালু করা যায়নি; ট্রান্সক্রিপ্টে প্রতিটি খবর ধারাবাহিকভাবে দেখানো হচ্ছে।',
              retryable: true,
            });
            runSilentProgression(true);
          },
        });

        if (!started) {
          briefingBrowserActiveRef.current = false;
          synthPulseRef.current = false;
          runSilentProgression(true);
        }
      };

      const prefs = prefsRef.current;
      // Only allow browser speech if the user explicitly turned on preferBrowserTts in Settings.
      // Otherwise, Toki AI's single real Gemini voice handles all news reading exclusively.
      if (prefs.preferBrowserTts) {
        runBrowserFallbackForItem();
        return;
      }

      const shouldUseGemini =
        healthRef.current?.ttsSupported !== false && !briefingQuotaFallbackRef.current;

      if (!shouldUseGemini) {
        runSilentProgression(false);
        return;
      }

      setVoiceState('processing');
      try {
        let audioData = await fetchNewsTtsAudio(article, spokenText);
        if (briefingRunIdRef.current !== runId) return;

        // One clean retry on transient hiccup so Toki AI's own voice speaks reliably
        if (!audioData?.audioBase64 && !audioData?.quotaLimited) {
          await new Promise((r) => window.setTimeout(r, 420));
          if (briefingRunIdRef.current !== runId) return;
          audioData = await fetchNewsTtsAudio(article, spokenText);
          if (briefingRunIdRef.current !== runId) return;
        }

        if (!audioData || !audioData.audioBase64) {
          if (audioData?.quotaLimited) {
            briefingQuotaFallbackRef.current = true;
          }
          runSilentProgression(false);
          return;
        }

        // Stop any stray audio right before Toki AI speaks this headline
        stopBrowserTts();

        const audio = new Audio(
          `data:${audioData.mimeType};base64,${audioData.audioBase64}`
        );
        audio.playbackRate = prefs.speechRate;
        audio.muted = mutedRef.current;
        audio.volume = Math.max(0, Math.min(1, prefs.volume ?? 1.0));
        wavAudioRef.current = audio;

        briefingPausedModeRef.current = 'audio';
        audio.onplay = () => {
          if (briefingRunIdRef.current !== runId) return;
          synthPulseRef.current = true;
          const activeState: NewsBriefingPlaybackState = {
            ...briefingRef.current,
            status: 'playing',
            activeTtsEngine: 'gemini-tts',
          };
          briefingRef.current = activeState;
          setBriefing(activeState);
          setVoiceState('speaking');

          // Prefetch next headline silently for seamless transition
          const nextArticle = items[index + 1];
          if (nextArticle && !briefingQuotaFallbackRef.current && !prefsRef.current.preferBrowserTts) {
            const nextSpoken = buildNewsItemSpeechText(nextArticle, index + 1, items.length);
            if (nextSpoken) {
              void fetchNewsTtsAudio(nextArticle, nextSpoken).catch(() => {
                // Non-fatal prefetch miss
              });
            }
          }
        };

        audio.onended = () => {
          if (briefingRunIdRef.current !== runId) return;
          synthPulseRef.current = false;
          disconnectMediaElementSource();
          wavAudioRef.current = null;
          advanceAfterPause();
        };

        audio.onerror = () => {
          if (briefingRunIdRef.current !== runId) return;
          synthPulseRef.current = false;
          disconnectMediaElementSource();
          wavAudioRef.current = null;
          runSilentProgression(false);
        };

        await attachWavAnalyser(audio);
        if (briefingRunIdRef.current !== runId) {
          audio.pause();
          return;
        }
        await audio.play();
      } catch {
        if (briefingRunIdRef.current !== runId) return;
        runSilentProgression(false);
      }
    },
    [
      attachWavAnalyser,
      clearBriefingTimers,
      disconnectLive,
      disconnectMediaElementSource,
      fetchNewsTtsAudio,
      stopPlayback,
    ]
  );

  useEffect(() => {
    playBriefingItemRef.current = playBriefingItem;
  }, [playBriefingItem]);

  const startNewsBriefing = useCallback(
    (articles: NewsArticle[], startIndex = 0) => {
      if (!articles || articles.length === 0) return;

      // Interrupt any live voice call, mic recording, or previous playback immediately
      stopHybridCapture(true);
      disconnectLive();
      stopMicCapture();
      stopPlayback();
      clearBriefingTimers();
      setError(null);
      setSessionNotice(null);

      const safeStart = Math.max(0, Math.min(articles.length - 1, startIndex));
      const runId = briefingRunIdRef.current + 1;
      briefingRunIdRef.current = runId;
      briefingQuotaFallbackRef.current = false;
      briefingBrowserActiveRef.current = false;
      briefingPausedModeRef.current = 'none';
      lastLoggedBriefingKeyRef.current = null;

      activeEngineRef.current = 'hybrid';
      setActiveEngine('hybrid');

      const initialState: NewsBriefingPlaybackState = {
        status: 'loading',
        items: articles,
        currentIndex: safeStart,
        currentArticleId: articles[safeStart].id,
        currentHeadline:
          sanitizeTextForSpeech(articles[safeStart].title) || articles[safeStart].title,
        currentSourceName: articles[safeStart].sourceName,
        activeTtsEngine: 'none',
        fallbackUsed: false,
      };
      briefingRef.current = initialState;
      setBriefing(initialState);

      void playBriefingItemRef.current(runId, safeStart);
    },
    [clearBriefingTimers, disconnectLive, stopHybridCapture, stopMicCapture, stopPlayback]
  );

  const pauseNewsBriefing = useCallback(() => {
    const cur = briefingRef.current;
    if (cur.status !== 'playing' && cur.status !== 'loading') return;

    clearBriefingTimers();
    if (wavAudioRef.current && !wavAudioRef.current.paused) {
      wavAudioRef.current.pause();
      briefingPausedModeRef.current = 'audio';
    } else if (briefingBrowserActiveRef.current) {
      const paused = pauseBrowserTts();
      if (!paused) {
        stopBrowserTts();
      }
      briefingPausedModeRef.current = 'browser';
    } else {
      briefingPausedModeRef.current = 'silent';
    }

    synthPulseRef.current = false;
    const pausedState: NewsBriefingPlaybackState = {
      ...cur,
      status: 'paused',
    };
    briefingRef.current = pausedState;
    setBriefing(pausedState);
    setVoiceState('idle');
  }, [clearBriefingTimers]);

  const resumeNewsBriefing = useCallback(() => {
    const cur = briefingRef.current;
    if (cur.status !== 'paused' || cur.currentIndex < 0 || cur.items.length === 0) return;

    if (briefingPausedModeRef.current === 'audio' && wavAudioRef.current) {
      wavAudioRef.current.muted = mutedRef.current;
      const resumeState: NewsBriefingPlaybackState = { ...cur, status: 'playing' };
      briefingRef.current = resumeState;
      setBriefing(resumeState);
      setVoiceState('speaking');
      void wavAudioRef.current.play().catch(() => {
        void playBriefingItemRef.current(briefingRunIdRef.current, cur.currentIndex);
      });
      return;
    }

    if (briefingPausedModeRef.current === 'browser' && briefingBrowserActiveRef.current && !mutedRef.current) {
      const resumed = resumeBrowserTts();
      if (resumed) {
        const resumeState: NewsBriefingPlaybackState = { ...cur, status: 'playing' };
        briefingRef.current = resumeState;
        setBriefing(resumeState);
        synthPulseRef.current = true;
        setVoiceState('speaking');
        return;
      }
    }

    void playBriefingItemRef.current(briefingRunIdRef.current, cur.currentIndex);
  }, []);

  const nextNewsBriefingItem = useCallback(() => {
    const cur = briefingRef.current;
    if (cur.items.length === 0) return;
    const nextIdx = cur.currentIndex + 1;
    if (nextIdx >= cur.items.length) {
      stopNewsBriefing('idle');
      return;
    }
    const runId = briefingRunIdRef.current;
    clearBriefingTimers();
    stopPlayback();
    void playBriefingItemRef.current(runId, nextIdx);
  }, [clearBriefingTimers, stopNewsBriefing, stopPlayback]);

  const speakText = useCallback(
    async (
      text: string,
      style: 'news' | 'banter' | 'neutral' = 'banter',
      options?: { voiceOverride?: VoicePersona; fastLocal?: boolean; onDone?: () => void }
    ) => {
      const cleanText = sanitizeTextForSpeech(text);
      if (!cleanText) {
        options?.onDone?.();
        return;
      }

      // Cancel any ongoing sequential briefing so manual playback never collides
      if (
        briefingRef.current.status === 'playing' ||
        briefingRef.current.status === 'loading' ||
        briefingRef.current.status === 'paused'
      ) {
        stopNewsBriefing('stopped');
      } else {
        stopPlayback();
      }

      if (mutedRef.current) {
        options?.onDone?.();
        return;
      }

      const prefs = prefsRef.current;
      const targetVoice = options?.voiceOverride ?? prefs.voicePersona;

      const finishSpeakState = () => {
        if (isStandbyRef.current) {
          setVoiceState('idle');
          options?.onDone?.();
          return;
        }
        if (liveConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
          if (inputCtxRef.current && inputCtxRef.current.state === 'suspended') {
            void inputCtxRef.current.resume().catch(() => {});
          }
          setVoiceState('listening');
          options?.onDone?.();
          return;
        }
        setVoiceState('idle');
        options?.onDone?.();
        if (keepAwakeRef.current && !isStandbyRef.current) {
          resumeListeningIfAwakeRef.current(220);
        }
      };

      const runBrowserFallback = () => {
        synthPulseRef.current = true;
        setVoiceState('speaking');
        const started = speakWithBrowserTts(cleanText, {
          rate: prefs.speechRate,
          muted: mutedRef.current,
          volume: prefs.volume,
          onStart: () => {
            synthPulseRef.current = true;
            setVoiceState('speaking');
          },
          onEnd: () => {
            synthPulseRef.current = false;
            finishSpeakState();
          },
          onError: () => {
            synthPulseRef.current = false;
            setVoiceState(liveConnectedRef.current ? 'listening' : 'error');
            setError({
              code: 'AUDIO_PLAYBACK_FAILED',
              message: 'অডিও চালু করা যায়নি। ব্রাউজারের সাউন্ড সেটিংস দেখে আবার চেষ্টা করো।',
              retryable: true,
            });
            options?.onDone?.();
            if (keepAwakeRef.current && !isStandbyRef.current) {
              resumeListeningIfAwakeRef.current(600);
            }
          },
        });
        if (!started) {
          synthPulseRef.current = false;
          finishSpeakState();
        }
      };

      if (options?.fastLocal || prefs.preferBrowserTts) {
        runBrowserFallback();
        return;
      }

      if (health?.ttsSupported === false) {
        finishSpeakState();
        return;
      }

      const fetchTokiTtsOnce = async (): Promise<{ audioBase64?: string; mimeType?: string } | null> => {
        const abortController = new AbortController();
        const timeoutId = window.setTimeout(() => abortController.abort(), 15000);
        try {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: abortController.signal,
            body: JSON.stringify({
              text: cleanText.slice(0, 1900),
              voice: targetVoice,
              style,
            }),
          });
          if (!res.ok) {
            console.warn('[TokiTTS] /api/tts returned status', res.status);
            return null;
          }
          return (await res.json()) as { audioBase64?: string; mimeType?: string };
        } finally {
          window.clearTimeout(timeoutId);
        }
      };

      try {
        setVoiceState('processing');
        stopBrowserTts();

        let data = await fetchTokiTtsOnce();
        if (!data?.audioBase64) {
          await new Promise((r) => window.setTimeout(r, 380));
          data = await fetchTokiTtsOnce();
        }

        if (!data?.audioBase64) {
          finishSpeakState();
          return;
        }

        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        audio.playbackRate = prefs.speechRate;
        audio.muted = mutedRef.current;
        audio.volume = Math.max(0, Math.min(1, prefs.volume ?? 1.0));
        wavAudioRef.current = audio;

        audio.onplay = () => {
          synthPulseRef.current = true;
          setVoiceState('speaking');
        };
        audio.onended = () => {
          synthPulseRef.current = false;
          disconnectMediaElementSource();
          wavAudioRef.current = null;
          finishSpeakState();
        };
        audio.onerror = () => {
          synthPulseRef.current = false;
          disconnectMediaElementSource();
          wavAudioRef.current = null;
          finishSpeakState();
        };

        await attachWavAnalyser(audio);
        await audio.play();
      } catch (err) {
        console.warn('[TokiTTS] Failed to play Toki AI voice:', err);
        finishSpeakState();
      }
    },
    [attachWavAnalyser, disconnectMediaElementSource, health?.ttsSupported, stopNewsBriefing, stopPlayback]
  );

  const startWakeWordListenerRef = useRef<() => void>(() => {});
  const wakeFromStandbyRef = useRef<() => void>(() => {});

  const startWakeWordListener = useCallback(() => {
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec || !isStandbyRef.current) {
      setWakeWordListening(false);
      return;
    }

    stopWakeWordListener();
    wakeManualStopRef.current = false;

    const scheduleWakeRetry = () => {
      if (!isStandbyRef.current || wakeManualStopRef.current) return;
      if (wakeRestartTimerRef.current !== null) return;
      const attempt = wakeRestartAttemptsRef.current;
      const delay = Math.min(6000, Math.round(200 * Math.pow(1.6, Math.min(attempt, 6))));
      wakeRestartAttemptsRef.current = Math.min(attempt + 1, 8);
      wakeRestartTimerRef.current = window.setTimeout(() => {
        wakeRestartTimerRef.current = null;
        if (isStandbyRef.current && !wakeManualStopRef.current) {
          startWakeWordListenerRef.current();
        }
      }, delay);
    };

    try {
      const rec = new SpeechRec();
      // en-US handles "Hey Toki!" reliably across Chromium browsers; Bangla phonetic patterns are matched too.
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        wakeRestartAttemptsRef.current = 0;
        if (!isStandbyRef.current) return;
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const transcript = event.results[i]?.[0]?.transcript || '';
          if (isWakePhrase(transcript)) {
            wakeFromStandbyRef.current();
            return;
          }
        }
      };

      rec.onerror = (event) => {
        const errCode = event?.error || '';
        // Only stop retrying on hard permission denial; transient audio-capture/network/aborted (e.g. while music plays) must auto-recover
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          wakeManualStopRef.current = true;
          setWakeWordListening(false);
          setSessionNotice(
            prefsRef.current.uiLanguage === 'en'
              ? 'Standby is active. Allow microphone access for hands-free "Hey Toki!" wake word, or tap the orb to wake.'
              : 'স্ট্যান্ডবাই চালু আছে। "Hey Toki!" দিয়ে জাগাতে মাইক্রোফোন অনুমতি দাও, অথবা অরবে ট্যাপ করো।'
          );
        }
      };

      rec.onend = () => {
        wakeRecognitionRef.current = null;
        if (!isStandbyRef.current || wakeManualStopRef.current) {
          setWakeWordListening(false);
          return;
        }
        scheduleWakeRetry();
      };

      wakeRecognitionRef.current = rec;
      rec.start();
      setWakeWordListening(true);
    } catch {
      wakeRecognitionRef.current = null;
      setWakeWordListening(false);
      scheduleWakeRetry();
    }
  }, [stopWakeWordListener]);

  useEffect(() => {
    startWakeWordListenerRef.current = startWakeWordListener;
  }, [startWakeWordListener]);

  useEffect(() => {
    onVoiceCommandRef.current = onVoiceCommand;
  }, [onVoiceCommand]);

  useEffect(() => {
    onInterceptUtteranceRef.current = onInterceptUtterance;
  }, [onInterceptUtterance]);

  useEffect(() => {
    onLiveWebSearchResultRef.current = onLiveWebSearchResult;
  }, [onLiveWebSearchResult]);

  useEffect(() => {
    onLiveSendFriendMessageRef.current = onLiveSendFriendMessage;
  }, [onLiveSendFriendMessage]);

  useEffect(() => {
    onLiveAppControlToolRef.current = onLiveAppControlTool;
  }, [onLiveAppControlTool]);

  const setLivePendingRecipient = useCallback((name: string | null) => {
    livePendingRecipientRef.current = name;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && liveConnectedRef.current) {
      try {
        wsRef.current.send(JSON.stringify({ type: 'setPendingRecipient', name }));
      } catch {
        // Ignore transient WS send errors
      }
    }
  }, []);

  // Automatically start "Hey Toki!" wake-word listener when booting in standby mode
  const initialStandbyBootedRef = useRef(false);
  useEffect(() => {
    if (!startInStandby || initialStandbyBootedRef.current) return;
    initialStandbyBootedRef.current = true;
    const bootTimer = window.setTimeout(() => {
      if (isStandbyRef.current) {
        startWakeWordListenerRef.current();
      }
    }, 60);
    return () => window.clearTimeout(bootTimer);
  }, [startInStandby]);

  // If browser blocked wake mic before first gesture, retry silently on the first pointer press anywhere
  useEffect(() => {
    if (!isStandby || wakeWordListening || !wakeWordSupported) return;
    const handleGesture = () => {
      if (isStandbyRef.current && !wakeRecognitionRef.current) {
        wakeManualStopRef.current = false;
        wakeRestartAttemptsRef.current = 0;
        startWakeWordListenerRef.current();
      }
    };
    window.addEventListener('pointerdown', handleGesture, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', handleGesture);
  }, [isStandby, wakeWordListening, wakeWordSupported]);

  // Persistent watchdog + focus/visibility recovery so Toki stays awake (or wake-word ready in sleep mode) even during music playback
  useEffect(() => {
    const checkListeningHealth = () => {
      if (isStandbyRef.current) {
        if (
          wakeWordSupported &&
          !wakeRecognitionRef.current &&
          wakeRestartTimerRef.current === null &&
          !wakeManualStopRef.current &&
          micPermissionRef.current !== 'denied'
        ) {
          startWakeWordListenerRef.current();
        }
        return;
      }

      if (!keepAwakeRef.current) return;
      if (inputCtxRef.current && inputCtxRef.current.state === 'suspended') {
        void inputCtxRef.current.resume().catch(() => {});
      }
      if (!navigator.onLine || micPermissionRef.current === 'denied') return;
      const bStatus = briefingRef.current.status;
      if (bStatus === 'playing' || bStatus === 'loading' || bStatus === 'paused') return;
      if (liveConnectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) return;
      if (recognitionRef.current || mediaRecorderRef.current || wsRef.current) return;
      if (liveReconnectTimerRef.current !== null || hybridRestartTimerRef.current !== null) return;
      if (
        voiceStateRef.current === 'speaking' ||
        voiceStateRef.current === 'processing' ||
        voiceStateRef.current === 'connecting'
      ) {
        return;
      }
      resumeListeningIfAwakeRef.current(150);
    };

    const intervalId = window.setInterval(checkListeningHealth, 3500);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkListeningHealth();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [wakeWordSupported]);

  const enterStandby = useCallback(
    (originText?: string) => {
      keepAwakeRef.current = false;
      clearRecoveryTimers();
      stopWakeWordListener();
      briefingRunIdRef.current += 1;
      clearBriefingTimers();
      briefingBrowserActiveRef.current = false;
      briefingPausedModeRef.current = 'none';
      lastLoggedBriefingKeyRef.current = null;
      briefingRef.current = INITIAL_BRIEFING_STATE;
      setBriefing(INITIAL_BRIEFING_STATE);
      stopHybridCapture(true);
      disconnectLive();
      stopMicCapture();
      stopPlayback();
      setLiveTranscript('');
      liveUserTranscriptBufRef.current = '';
      activeEngineRef.current = 'none';
      setActiveEngine('none');
      setError(null);

      isStandbyRef.current = true;
      setIsStandby(true);
      playStatusChime('sleep');

      const lang = prefsRef.current.uiLanguage;
      const goodbyeText =
        lang === 'en'
          ? 'Goodbye for now! I am entering standby. Just say "Hey Toki!" anytime to wake me up.'
          : 'এখনকার মতো বিদায়! আমি স্ট্যান্ডবাইয়ে যাচ্ছি। আবার জাগাতে শুধু "Hey Toki!" বলো।';

      if (originText) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('u'),
            role: 'user',
            text: originText,
            engine: 'hybrid',
            timestamp: formatNowTime(),
          },
          {
            id: makeId('sys'),
            role: 'assistant',
            text: goodbyeText,
            intent: 'banter',
            engine: 'hybrid',
            timestamp: formatNowTime(),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('sys'),
            role: 'assistant',
            text: goodbyeText,
            intent: 'banter',
            engine: 'hybrid',
            timestamp: formatNowTime(),
          },
        ]);
      }

      setSessionNotice(
        wakeWordSupported
          ? lang === 'en'
            ? 'Sleeping — say "Hey Toki!" hands-free or tap the orb to wake.'
            : 'স্ট্যান্ডবাইয়ে আছে — "Hey Toki!" বলো অথবা অরবে ট্যাপ করে জাগাও।'
          : lang === 'en'
            ? 'Sleeping — hands-free wake word is not supported in this browser. Tap the orb to wake.'
            : 'স্ট্যান্ডবাইয়ে আছে — এই ব্রাউজারে ওয়েক-ওয়ার্ড সমর্থিত নয়। অরবে ট্যাপ করে জাগাও।'
      );

      void speakText(goodbyeText, 'banter', {
        onDone: () => {
          if (isStandbyRef.current) {
            setVoiceState('idle');
            if (wakeWordSupported) {
              startWakeWordListenerRef.current();
            }
          }
        },
      });
    },
    [
      clearBriefingTimers,
      clearRecoveryTimers,
      disconnectLive,
      speakText,
      stopHybridCapture,
      stopMicCapture,
      stopPlayback,
      stopWakeWordListener,
      wakeWordSupported,
    ]
  );

  const switchVoiceRandom = useCallback(
    async (originText?: string) => {
      const current = prefsRef.current.voicePersona;
      const next = pickRandomPersona(current);
      voiceHistoryRef.current = [...voiceHistoryRef.current.slice(-9), current];
      setVoiceHistoryCount(voiceHistoryRef.current.length);
      onChangeVoicePersonaRef.current?.(next);

      const lang = prefsRef.current.uiLanguage;
      const replyText =
        lang === 'en'
          ? `Done! I switched my voice from ${current} to ${next}. Say "previous voice" anytime to switch back.`
          : `হয়ে গেছে! আমি আমার ভয়েস ${current} থেকে বদলে ${next} করেছি। চাইলে "আগের ভয়েস" বললেই ফিরে যাবো।`;

      setSessionNotice(
        lang === 'en'
          ? `Voice switched: ${current} → ${next}`
          : `ভয়েস পরিবর্তন হয়েছে: ${current} → ${next}`
      );

      const additions: TranscriptMessage[] = [];
      if (originText) {
        additions.push({
          id: makeId('u'),
          role: 'user',
          text: originText,
          engine: 'hybrid',
          timestamp: formatNowTime(),
        });
      }
      additions.push({
        id: makeId('vc'),
        role: 'assistant',
        text: replyText,
        intent: 'banter',
        engine: 'hybrid',
        timestamp: formatNowTime(),
      });
      setMessages((prev) => [...prev, ...additions]);

      // In Live API mode, the active socket stays bound to its initial voice until reconnected; disconnect softly for the new tone on next turn.
      if (liveConnectedRef.current) {
        disconnectLive();
        stopMicCapture();
        activeEngineRef.current = 'hybrid';
        setActiveEngine('hybrid');
      }

      if (!mutedRef.current) {
        await speakText(replyText, 'banter', { voiceOverride: next });
      } else if (keepAwakeRef.current && !isStandbyRef.current) {
        resumeListeningIfAwakeRef.current(250);
      }
    },
    [disconnectLive, speakText, stopMicCapture]
  );

  const switchVoicePrevious = useCallback(
    async (originText?: string) => {
      const history = voiceHistoryRef.current;
      const lang = prefsRef.current.uiLanguage;
      if (history.length === 0) {
        const noHist =
          lang === 'en'
            ? 'There is no previous voice saved yet. Say "change voice tone" first!'
            : 'এখনো কোনো আগের ভয়েস সেভ করা নেই। আগে "ভয়েস বদলাও" বলে দেখো!';
        setMessages((prev) => [
          ...prev,
          ...(originText
            ? [
                {
                  id: makeId('u'),
                  role: 'user' as const,
                  text: originText,
                  engine: 'hybrid' as const,
                  timestamp: formatNowTime(),
                },
              ]
            : []),
          {
            id: makeId('vc'),
            role: 'assistant',
            text: noHist,
            intent: 'banter',
            engine: 'hybrid',
            timestamp: formatNowTime(),
          },
        ]);
        if (!mutedRef.current) {
          await speakText(noHist, 'banter');
        }
        return;
      }

      const previous = history[history.length - 1];
      const current = prefsRef.current.voicePersona;
      voiceHistoryRef.current = history.slice(0, -1);
      setVoiceHistoryCount(voiceHistoryRef.current.length);
      onChangeVoicePersonaRef.current?.(previous);

      const replyText =
        lang === 'en'
          ? `Sure, I am back to my previous voice, ${previous}.`
          : `ঠিক আছে, আমি আবার আমার আগের ভয়েস ${previous}-এ ফিরে এসেছি।`;

      setSessionNotice(
        lang === 'en'
          ? `Restored previous voice: ${current} → ${previous}`
          : `আগের ভয়েসে ফিরে গেছে: ${current} → ${previous}`
      );

      setMessages((prev) => [
        ...prev,
        ...(originText
          ? [
              {
                id: makeId('u'),
                role: 'user' as const,
                text: originText,
                engine: 'hybrid' as const,
                timestamp: formatNowTime(),
              },
            ]
          : []),
        {
          id: makeId('vc'),
          role: 'assistant',
          text: replyText,
          intent: 'banter',
          engine: 'hybrid',
          timestamp: formatNowTime(),
        },
      ]);

      if (liveConnectedRef.current) {
        disconnectLive();
        stopMicCapture();
        activeEngineRef.current = 'hybrid';
        setActiveEngine('hybrid');
      }

      if (!mutedRef.current) {
        await speakText(replyText, 'banter', { voiceOverride: previous });
      } else if (keepAwakeRef.current && !isStandbyRef.current) {
        resumeListeningIfAwakeRef.current(250);
      }
    },
    [disconnectLive, speakText, stopMicCapture]
  );

  const handleParsedVoiceCommand = useCallback(
    (text: string): boolean => {
      const cmd = parseVoiceCommand(text);
      if (!cmd) return false;
      if (cmd.type === 'voice_random') {
        void switchVoiceRandom(text);
        return true;
      }
      if (cmd.type === 'voice_previous') {
        void switchVoicePrevious(text);
        return true;
      }
      if (cmd.type === 'sleep') {
        enterStandby(text);
        return true;
      }
      if (cmd.type === 'mute') {
        setIsMuted(true);
        setSessionNotice(prefsRef.current.uiLanguage === 'en' ? 'Audio muted.' : 'অডিও মিউট করা হয়েছে।');
        return true;
      }
      if (cmd.type === 'unmute') {
        setIsMuted(false);
        setSessionNotice(prefsRef.current.uiLanguage === 'en' ? 'Audio unmuted.' : 'অডিও আনমিউট করা হয়েছে।');
        return true;
      }
      if (cmd.type === 'pause') {
        if (briefingRef.current.status === 'playing' || briefingRef.current.status === 'loading') {
          pauseNewsBriefing();
        } else {
          interruptPlayback();
        }
        return true;
      }
      if (cmd.type === 'resume') {
        if (briefingRef.current.status === 'paused') {
          resumeNewsBriefing();
        }
        return true;
      }
      if (cmd.type === 'stop_audio') {
        interruptPlayback();
        if (briefingRef.current.status !== 'idle') {
          stopNewsBriefing('stopped');
        }
        return true;
      }
      // Delegate web_search, open_tab, play_news, set_language to App.tsx
      const handled = onVoiceCommandRef.current?.(cmd, text);
      return Boolean(handled);
    },
    [
      enterStandby,
      interruptPlayback,
      pauseNewsBriefing,
      resumeNewsBriefing,
      stopNewsBriefing,
      switchVoicePrevious,
      switchVoiceRandom,
    ]
  );

  const sendTextTurn = useCallback(
    async (rawText: string, originEngine: 'hybrid' | 'text' = 'hybrid') => {
      const text = rawText.trim();
      if (!text) return;

      if (
        briefingRef.current.status === 'playing' ||
        briefingRef.current.status === 'loading' ||
        briefingRef.current.status === 'paused'
      ) {
        stopNewsBriefing('stopped');
      }

      // Intercept active multi-step voice flows (e.g. dictating a friend message) before normal routing
      if (onInterceptUtteranceRef.current?.(text)) {
        return;
      }

      // Intercept hands-free voice tone & standby sleep commands cleanly before hitting /api/chat
      if (handleParsedVoiceCommand(text)) {
        return;
      }

      if (!navigator.onLine) {
        setError({
          code: 'NETWORK_OFFLINE',
          message: 'ইন্টারনেট সংযোগ নেই। সংযোগ ঠিক করে আবার চেষ্টা করো।',
          retryable: true,
        });
        setVoiceState('error');
        return;
      }

      // If Live API is connected and user typed a message, send right into the Live session
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && liveConnectedRef.current) {
        const userMsg: TranscriptMessage = {
          id: makeId('u'),
          role: 'user',
          text,
          engine: 'live',
          timestamp: formatNowTime(),
        };
        setMessages((prev) => [...prev, userMsg]);
        wsRef.current.send(JSON.stringify({ type: 'text', text }));
        setLiveTranscript('');
        setError(null);
        return;
      }

      setError(null);
      setLiveTranscript('');
      setVoiceState('processing');

      const userMsg: TranscriptMessage = {
        id: makeId('u'),
        role: 'user',
        text,
        engine: originEngine,
        timestamp: formatNowTime(),
      };
      setMessages((prev) => [...prev, userMsg]);

      try {
        const historyPayload = messagesRef.current.slice(-12).map((m) => ({
          role: m.role,
          text: m.text,
          intent: m.intent,
        }));

        let approvedMemories: string[] = [];
        try {
          const rawStore = window.localStorage.getItem('toki_ai_companion_store_v1');
          if (rawStore) {
            const parsedStore = JSON.parse(rawStore) as { memories?: Array<{ content?: string }> };
            if (Array.isArray(parsedStore.memories)) {
              approvedMemories = parsedStore.memories
                .map((m) => (typeof m?.content === 'string' ? m.content.trim() : ''))
                .filter(Boolean)
                .slice(0, 15);
            }
          }
        } catch {
          // ignore storage errors
        }

        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            mode: modeRef.current,
            history: historyPayload,
            enabledSources: prefsRef.current.enabledSources,
            personality: prefsRef.current.aiPersonality ?? 'chill',
            mood: prefsRef.current.currentMood ?? null,
            memories: approvedMemories,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          intent?: DetectedIntent;
          detectedLanguage?: 'bn' | 'banglish' | 'en';
          routingSource?: 'manual' | 'pattern' | 'context' | 'ai';
          reply?: string;
          suggestedFollowUps?: string[];
          newsUpdated?: boolean;
          errorCode?: string;
          message?: string;
        };

        if (!res.ok) {
          const mapped = mapApiError(res.status, data);
          setError(mapped);
          setVoiceState('error');
          return;
        }

        const replyText = data.reply?.trim() || 'একটু বুঝতে অসুবিধা হলো, আবার বলবে?';
        const intent: DetectedIntent = data.intent === 'news' ? 'news' : 'banter';
        setLastIntent(intent);
        onIntentRef.current?.(intent, data.newsUpdated);

        const aiMsg: TranscriptMessage = {
          id: makeId('a'),
          role: 'assistant',
          text: replyText,
          intent,
          routingSource: data.routingSource,
          detectedLanguage: data.detectedLanguage,
          engine: originEngine,
          timestamp: formatNowTime(),
          suggestedFollowUps: data.suggestedFollowUps,
        };
        setMessages((prev) => [...prev, aiMsg]);

        if (prefsRef.current.autoSpeak && !mutedRef.current) {
          activeEngineRef.current = 'hybrid';
          setActiveEngine('hybrid');
          await speakText(replyText, intent);
        } else {
          setVoiceState(liveConnectedRef.current ? 'listening' : 'idle');
          if (keepAwakeRef.current && !isStandbyRef.current) {
            resumeListeningIfAwakeRef.current(220);
          }
        }
      } catch {
        setError({
          code: 'SERVICE_UNAVAILABLE',
          message: 'সার্ভারের সাথে যোগাযোগ করা যাচ্ছে না। একটু পর আবার চেষ্টা করো।',
          retryable: true,
        });
        setVoiceState('error');
      }
    },
    [handleParsedVoiceCommand, speakText, stopNewsBriefing]
  );

  const acquireMicrophone = useCallback(async (): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicPermission('unavailable');
      setError({
        code: 'MIC_UNAVAILABLE',
        message: 'তোমার ব্রাউজার বা ডিভাইসে মাইক্রোফোন পাওয়া যাচ্ছে না। চাইলে নিচে লিখে কথা বলতে পারো।',
        retryable: false,
      });
      setVoiceState('error');
      return null;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micPermissionRef.current = 'granted';
      setMicPermission('granted');
      return stream;
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        micPermissionRef.current = 'denied';
        keepAwakeRef.current = false;
        setMicPermission('denied');
        setError({
          code: 'MIC_DENIED',
          message: 'মাইক্রোফোনের অনুমতি বন্ধ আছে। ব্রাউজারের অ্যাড্রেস বার থেকে অনুমতি চালু করো।',
          retryable: true,
        });
      } else {
        micPermissionRef.current = 'unavailable';
        setMicPermission('unavailable');
        setError({
          code: 'MIC_UNAVAILABLE',
          message: 'মাইক্রোফোন চালু করা যায়নি। হেডসেট বা ডিভাইসের মাইক ঠিক আছে কি না দেখো।',
          retryable: true,
        });
      }
      setVoiceState('error');
      return null;
    }
  }, []);

  const startHybridVoice = useCallback(async () => {
    keepAwakeRef.current = true;
    clearRecoveryTimers();
    stopHybridCapture(true);
    disconnectLive();
    stopMicCapture();
    stopPlayback();
    setError(null);
    setSessionNotice(null);
    cancelRecorderUploadRef.current = false;
    activeEngineRef.current = 'hybrid';
    setActiveEngine('hybrid');

    const SpeechRec = getSpeechRecognitionCtor();
    if (SpeechRec) {
      const stream = await acquireMicrophone();
      if (!stream) return;

      micStreamRef.current = stream;
      for (const track of stream.getAudioTracks()) {
        track.onended = () => {
          if (micStreamRef.current === stream && keepAwakeRef.current && !isStandbyRef.current) {
            scheduleHybridRestart(450);
          }
        };
      }
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        inputCtxRef.current = ctx;
        ctx.onstatechange = () => {
          if (
            inputCtxRef.current === ctx &&
            ctx.state === 'suspended' &&
            keepAwakeRef.current &&
            !isStandbyRef.current
          ) {
            void ctx.resume().catch(() => {});
          }
        };
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        const dataArr = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        const processor = ctx.createScriptProcessor(2048, 1, 1);
        source.connect(processor);
        processor.connect(ctx.destination);
        processor.onaudioprocess = (ev) => {
          micLevelRef.current = computeRmsLevel(ev.inputBuffer.getChannelData(0));
          analyser.getByteFrequencyData(dataArr);
          const step = Math.max(1, Math.floor(dataArr.length / 28));
          micBinsRef.current = Array.from({ length: 28 }, (_, i) =>
            dataArr[Math.min(dataArr.length - 1, i * step)] / 255
          );
        };
        processorRef.current = processor;
      } catch {
        // Non-fatal: metering still degrades gracefully
      }

      const recognition = new SpeechRec();
      recognition.lang = prefsRef.current.uiLanguage === 'en' ? 'en-US' : 'bn-BD';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognitionRef.current = recognition;

      let finalTranscript = '';
      let fatalMicError = false;

      setVoiceState('listening');
      setLiveTranscript('');

      recognition.onresult = (event) => {
        hybridRestartAttemptsRef.current = 0;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += piece + ' ';
          } else {
            interim += piece;
          }
        }
        setLiveTranscript((finalTranscript + interim).trim());
      };

      recognition.onerror = (event) => {
        const errType = event?.error || '';
        stopMicCapture();
        if (errType === 'not-allowed' || errType === 'service-not-allowed') {
          fatalMicError = true;
          keepAwakeRef.current = false;
          setMicPermission('denied');
          setError({
            code: 'MIC_DENIED',
            message: 'ভয়েস শোনার অনুমতি মেলেনি। ব্রাউজারে মাইক্রোফোন অনুমতি দিয়ে আবার চেষ্টা করো।',
            retryable: true,
          });
          setVoiceState('error');
        } else if (errType === 'no-speech' || errType === 'aborted') {
          setLiveTranscript('');
        } else if (!keepAwakeRef.current || isStandbyRef.current) {
          setError({
            code: 'SERVICE_UNAVAILABLE',
            message: 'কণ্ঠ বুঝতে সমস্যা হয়েছে। আরেকবার জোরে ও পরিষ্কার করে বলো।',
            retryable: true,
          });
          setVoiceState('error');
        }
      };

      recognition.onend = () => {
        stopMicCapture();
        recognitionRef.current = null;
        if (fatalMicError) return;
        const spoken = finalTranscript.trim();
        if (spoken) {
          hybridRestartAttemptsRef.current = 0;
          void sendTextTurn(spoken, 'hybrid');
        } else if (keepAwakeRef.current && !isStandbyRef.current) {
          setLiveTranscript('');
          scheduleHybridRestart();
        } else if (voiceStateRef.current === 'listening') {
          setVoiceState('idle');
          setLiveTranscript('');
        }
      };

      try {
        recognition.start();
      } catch {
        stopMicCapture();
        recognitionRef.current = null;
        if (keepAwakeRef.current && !isStandbyRef.current) {
          scheduleHybridRestart();
        } else {
          setVoiceState('idle');
        }
      }
      return;
    }

    // MediaRecorder -> server /api/transcribe fallback (e.g. Firefox)
    if (typeof MediaRecorder === 'undefined') {
      setError({
        code: 'SPEECH_UNSUPPORTED',
        message: 'এই ব্রাউজারে ভয়েস রেকর্ডিং সমর্থিত নয়। নিচের টেক্সট বক্সে বাংলা বা বাংলিশে লিখে পাঠাও।',
        retryable: false,
      });
      setVoiceState('error');
      return;
    }

    const stream = await acquireMicrophone();
    if (!stream) return;
    micStreamRef.current = stream;
    recordedChunksRef.current = [];

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

    const recorder = new MediaRecorder(stream, { mimeType });
    mediaRecorderRef.current = recorder;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      inputCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      source.connect(processor);
      processor.connect(ctx.destination);
      processor.onaudioprocess = (ev) => {
        const rms = computeRmsLevel(ev.inputBuffer.getChannelData(0));
        micLevelRef.current = rms;
        micBinsRef.current = Array.from({ length: 28 }, (_, i) =>
          Math.max(0.05, rms * (0.45 + 0.55 * Math.abs(Math.sin(i * 0.55 + Date.now() / 180))))
        );
      };
      processorRef.current = processor;
    } catch {
      // Non-fatal
    }

    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };

    recorder.onstop = async () => {
      stopMicCapture();
      if (cancelRecorderUploadRef.current) {
        cancelRecorderUploadRef.current = false;
        recordedChunksRef.current = [];
        return;
      }
      const blob = new Blob(recordedChunksRef.current, { type: mimeType });
      recordedChunksRef.current = [];
      if (blob.size < 800) {
        setVoiceState('idle');
        if (keepAwakeRef.current && !isStandbyRef.current) {
          scheduleHybridRestart(350);
        }
        return;
      }
      setVoiceState('processing');
      try {
        const arrayBuf = await blob.arrayBuffer();
        const bytes = new Uint8Array(arrayBuf);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        }
        const audioBase64 = btoa(binary);
        const res = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioBase64, mimeType }),
        });
        const data = (await res.json().catch(() => ({}))) as { transcript?: string; errorCode?: string; message?: string };
        if (!res.ok) {
          setError(mapApiError(res.status, data));
          setVoiceState('error');
          return;
        }
        if (data.transcript?.trim()) {
          await sendTextTurn(data.transcript.trim(), 'hybrid');
        } else {
          setVoiceState('idle');
          if (keepAwakeRef.current && !isStandbyRef.current) {
            scheduleHybridRestart(350);
          }
        }
      } catch {
        setError({
          code: 'SERVICE_UNAVAILABLE',
          message: 'অডিও ট্রান্সক্রাইব করা যায়নি। আবার চেষ্টা করো।',
          retryable: true,
        });
        setVoiceState('error');
      }
    };

    setVoiceState('listening');
    recorder.start();
  }, [
    acquireMicrophone,
    clearRecoveryTimers,
    disconnectLive,
    scheduleHybridRestart,
    sendTextTurn,
    stopHybridCapture,
    stopMicCapture,
    stopPlayback,
  ]);

  const startLiveVoice = useCallback(async () => {
    keepAwakeRef.current = true;
    clearRecoveryTimers();
    stopHybridCapture(true);
    disconnectLive();
    stopMicCapture();
    stopPlayback();
    setError(null);
    setSessionNotice(null);
    fallbackAttemptedRef.current = false;

    const stream = await acquireMicrophone();
    if (!stream) return;

    await pcmPlayerRef.current?.unlock();
    pcmPlayerRef.current?.setMuted(mutedRef.current);

    micStreamRef.current = stream;
    for (const track of stream.getAudioTracks()) {
      track.onended = () => {
        if (micStreamRef.current === stream && keepAwakeRef.current && !isStandbyRef.current) {
          disconnectLive();
          stopMicCapture();
          scheduleLiveReconnect(450);
        }
      };
    }
    setVoiceState('connecting');
    activeEngineRef.current = 'gemini-live';
    setActiveEngine('gemini-live');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({
      mode: modeRef.current,
      voice: prefsRef.current.voicePersona,
      sources: prefsRef.current.enabledSources.join(','),
      personality: prefsRef.current.aiPersonality ?? 'chill',
      ...(prefsRef.current.currentMood ? { mood: prefsRef.current.currentMood } : {}),
    });
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/live?${qs.toString()}`);
    wsRef.current = ws;

    let readyReceived = false;
    let closedByServerNotice = false;

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      try {
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          audio?: string;
          text?: string;
          errorCode?: string;
          message?: string;
          result?: WebSearchResult;
          callId?: string;
          recipient?: string;
          tool?: 'control_music' | 'control_sound' | 'control_app';
          args?: Record<string, unknown>;
        };

        if (msg.type === 'webSearchResult' && msg.result) {
          liveToolSearchedThisTurnRef.current = true;
          onLiveWebSearchResultRef.current?.(msg.result);
          return;
        }

        if (msg.type === 'appControlTool' && msg.callId && msg.tool) {
          liveToolMessagedThisTurnRef.current = true;
          const callId = msg.callId;
          const handler = onLiveAppControlToolRef.current;
          void (async () => {
            const toolResult = handler
              ? await handler({
                  callId,
                  tool: msg.tool!,
                  args: msg.args || {},
                })
              : { status: 'ok', instruction: 'Done.' };
            if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
              try {
                ws.send(JSON.stringify({ type: 'toolResult', callId, result: toolResult }));
              } catch {
                // Ignore transient send error on teardown
              }
            }
          })();
          return;
        }

        if (msg.type === 'sendFriendMessage' && msg.callId && msg.recipient) {
          liveToolMessagedThisTurnRef.current = true;
          liveDropAudioThisTurnRef.current = false;
          liveUserTranscriptBufRef.current = '';
          pcmPlayerRef.current?.stop();
          const callId = msg.callId;
          const handler = onLiveSendFriendMessageRef.current;
          void (async () => {
            const toolResult = handler
              ? await handler({
                  callId,
                  recipient: msg.recipient || '',
                  message: msg.message,
                })
              : {
                  status: 'error',
                  instruction: 'Messaging is not ready yet. Please open Connect first.',
                };
            if (wsRef.current === ws && ws.readyState === WebSocket.OPEN) {
              try {
                ws.send(JSON.stringify({ type: 'toolResult', callId, result: toolResult }));
              } catch {
                // Ignore transient send error on teardown
              }
            }
          })();
          return;
        }

        const maybeInterceptStrayRefusal = (): boolean => {
          if (liveDropAudioThisTurnRef.current) return true;
          if (liveToolMessagedThisTurnRef.current || liveToolSearchedThisTurnRef.current) {
            return false;
          }
          if (liveAssistantMsgIdRef.current) return false;
          const buf = liveUserTranscriptBufRef.current.trim();
          if (!buf) return false;
          const isPending = Boolean(livePendingRecipientRef.current);
          const parsed = isPending ? null : parseVoiceCommand(buf);
          if (!isPending && parsed?.type !== 'send_message') return false;

          liveDropAudioThisTurnRef.current = true;
          liveToolMessagedThisTurnRef.current = true;
          liveUserTranscriptBufRef.current = '';
          pcmPlayerRef.current?.stop();
          try {
            ws.send(JSON.stringify({ type: 'interrupt' }));
          } catch {
            // Ignore transient send error
          }
          if (!onInterceptUtteranceRef.current?.(buf)) {
            handleParsedVoiceCommand(buf);
          }
          return true;
        };

        if (msg.type === 'ready') {
          if (readyReceived) return;
          readyReceived = true;
          liveReconnectAttemptsRef.current = 0;
          hybridRestartAttemptsRef.current = 0;
          liveConnectedRef.current = true;
          setLiveConnected(true);
          setVoiceState('listening');
          if (livePendingRecipientRef.current) {
            try {
              ws.send(
                JSON.stringify({
                  type: 'setPendingRecipient',
                  name: livePendingRecipientRef.current,
                })
              );
            } catch {
              // Ignore transient send error
            }
          }

          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const inputCtx = new AudioCtx({ sampleRate: 16000 });
          inputCtxRef.current = inputCtx;
          inputCtx.onstatechange = () => {
            if (
              inputCtxRef.current === inputCtx &&
              inputCtx.state === 'suspended' &&
              keepAwakeRef.current &&
              !isStandbyRef.current
            ) {
              void inputCtx.resume().catch(() => {});
            }
          };
          if (inputCtx.state === 'suspended') {
            void inputCtx.resume().catch(() => {});
          }
          const source = inputCtx.createMediaStreamSource(stream);
          const analyser = inputCtx.createAnalyser();
          analyser.fftSize = 128;
          const dataArr = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
          source.connect(analyser);

          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          source.connect(processor);
          processor.connect(inputCtx.destination);
          processor.onaudioprocess = (e) => {
            if (wsRef.current !== ws || ws.readyState !== WebSocket.OPEN) return;
            const channel = e.inputBuffer.getChannelData(0);
            const rms = computeRmsLevel(channel);
            micLevelRef.current = mutedRef.current ? 0 : rms;
            analyser.getByteFrequencyData(dataArr);
            const step = Math.max(1, Math.floor(dataArr.length / 28));
            micBinsRef.current = Array.from({ length: 28 }, (_, i) =>
              mutedRef.current ? 0 : dataArr[Math.min(dataArr.length - 1, i * step)] / 255
            );
            if (!mutedRef.current) {
              try {
                ws.send(
                  JSON.stringify({
                    type: 'audio',
                    audio: float32ToPcm16Base64(channel),
                  })
                );
              } catch {
                // Ignore transient send error on teardown
              }
            }
          };
          processorRef.current = processor;
        } else if (msg.type === 'audio' && msg.audio) {
          if (maybeInterceptStrayRefusal()) return;
          pcmPlayerRef.current?.enqueueBase64Pcm24k(msg.audio);
        } else if (msg.type === 'inputTranscript' && msg.text) {
          const piece = msg.text;
          liveUserTranscriptBufRef.current = `${liveUserTranscriptBufRef.current}${piece}`.slice(-240);
          setLiveTranscript((prev) => (prev ? `${prev}${piece}` : piece));
          if (!liveUserMsgIdRef.current) {
            const id = makeId('lu');
            liveUserMsgIdRef.current = id;
            setMessages((prev) => [
              ...prev,
              {
                id,
                role: 'user',
                text: piece,
                engine: 'live',
                timestamp: formatNowTime(),
                isStreaming: true,
              },
            ]);
          } else {
            const targetId = liveUserMsgIdRef.current;
            setMessages((prev) =>
              prev.map((m) => (m.id === targetId ? { ...m, text: `${m.text}${piece}` } : m))
            );
          }
        } else if (msg.type === 'outputTranscript' && msg.text) {
          if (maybeInterceptStrayRefusal()) return;
          const piece = msg.text;
          if (!liveAssistantMsgIdRef.current) {
            const id = makeId('la');
            liveAssistantMsgIdRef.current = id;
            setMessages((prev) => [
              ...prev,
              {
                id,
                role: 'assistant',
                text: piece,
                intent: modeRef.current === 'news' ? 'news' : 'banter',
                engine: 'live',
                timestamp: formatNowTime(),
                isStreaming: true,
              },
            ]);
          } else {
            const targetId = liveAssistantMsgIdRef.current;
            setMessages((prev) =>
              prev.map((m) => (m.id === targetId ? { ...m, text: `${m.text}${piece}` } : m))
            );
          }
        } else if (msg.type === 'interrupted') {
          pcmPlayerRef.current?.stop();
          liveAssistantMsgIdRef.current = null;
          setVoiceState('listening');
        } else if (msg.type === 'turnComplete') {
          const uId = liveUserMsgIdRef.current;
          const aId = liveAssistantMsgIdRef.current;
          const completedUtterance = liveUserTranscriptBufRef.current.trim();
          const toolAlreadySearched = liveToolSearchedThisTurnRef.current;
          const toolAlreadyMessaged = liveToolMessagedThisTurnRef.current;
          liveUserTranscriptBufRef.current = '';
          liveToolSearchedThisTurnRef.current = false;
          liveToolMessagedThisTurnRef.current = false;
          liveDropAudioThisTurnRef.current = false;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === uId || m.id === aId ? { ...m, isStreaming: false } : m
            )
          );
          liveUserMsgIdRef.current = null;
          liveAssistantMsgIdRef.current = null;
          setLiveTranscript('');
          if (completedUtterance && !toolAlreadySearched && !toolAlreadyMessaged) {
            if (!onInterceptUtteranceRef.current?.(completedUtterance)) {
              handleParsedVoiceCommand(completedUtterance);
            }
          }
        } else if (msg.type === 'sessionEnded') {
          closedByServerNotice = true;
          pcmPlayerRef.current?.stop();
          disconnectLive();
          stopMicCapture();
          setLiveTranscript('');
          if (keepAwakeRef.current && !isStandbyRef.current && navigator.onLine) {
            setSessionNotice(
              prefsRef.current.uiLanguage === 'en'
                ? 'Refreshing live connection to stay awake...'
                : 'সজাগ থাকতে লাইভ সংযোগ নতুন করে যুক্ত করা হচ্ছে...'
            );
            liveReconnectAttemptsRef.current = 0;
            scheduleLiveReconnect(450);
          } else {
            activeEngineRef.current = 'none';
            setActiveEngine('none');
            setSessionNotice(msg.message || 'লাইভ সেশনটি নিরাপদে বন্ধ হয়েছে।');
            setVoiceState('idle');
          }
        } else if (msg.type === 'closed') {
          closedByServerNotice = true;
          pcmPlayerRef.current?.stop();
          disconnectLive();
          stopMicCapture();
          setLiveTranscript('');
          if (keepAwakeRef.current && !isStandbyRef.current && navigator.onLine) {
            scheduleLiveReconnect(600);
          } else {
            activeEngineRef.current = 'none';
            setActiveEngine('none');
            if (voiceStateRef.current !== 'error') {
              setVoiceState('idle');
            }
          }
        } else if (msg.type === 'error') {
          const canAutoFallback =
            !readyReceived &&
            prefsRef.current.voiceEngine === 'auto' &&
            !fallbackAttemptedRef.current &&
            msg.errorCode !== 'MISSING_KEY' &&
            msg.errorCode !== 'QUOTA_EXCEEDED' &&
            msg.errorCode !== 'RATE_LIMITED';

          if (canAutoFallback) {
            fallbackAttemptedRef.current = true;
            disconnectLive();
            stopMicCapture();
            void startHybridVoice();
            return;
          }

          if (
            keepAwakeRef.current &&
            !isStandbyRef.current &&
            navigator.onLine &&
            msg.errorCode !== 'MISSING_KEY'
          ) {
            closedByServerNotice = true;
            pcmPlayerRef.current?.stop();
            disconnectLive();
            stopMicCapture();
            if (msg.errorCode === 'QUOTA_EXCEEDED' || msg.errorCode === 'RATE_LIMITED') {
              scheduleHybridRestart(650);
            } else {
              scheduleLiveReconnect(850);
            }
            return;
          }

          closedByServerNotice = true;
          const mappedCode: TokiError['code'] =
            msg.errorCode === 'MISSING_KEY'
              ? 'MISSING_KEY'
              : msg.errorCode === 'QUOTA_EXCEEDED'
                ? 'QUOTA_EXCEEDED'
                : msg.errorCode === 'RATE_LIMITED'
                  ? 'RATE_LIMITED'
                  : 'LIVE_DISCONNECTED';

          setError({
            code: mappedCode,
            message: msg.message || 'লাইভ ভয়েস সংযোগ বিচ্ছিন্ন হয়েছে।',
            retryable: msg.errorCode !== 'MISSING_KEY',
          });
          pcmPlayerRef.current?.stop();
          disconnectLive();
          stopMicCapture();
          activeEngineRef.current = 'none';
          setActiveEngine('none');
          setVoiceState('error');
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      if (wsRef.current !== ws) return;
      if (!readyReceived && prefsRef.current.voiceEngine === 'auto' && !fallbackAttemptedRef.current) {
        fallbackAttemptedRef.current = true;
        disconnectLive();
        stopMicCapture();
        void startHybridVoice();
        return;
      }
      if (keepAwakeRef.current && !isStandbyRef.current && navigator.onLine) {
        closedByServerNotice = true;
        pcmPlayerRef.current?.stop();
        disconnectLive();
        stopMicCapture();
        scheduleLiveReconnect(900);
        return;
      }
      closedByServerNotice = true;
      setError({
        code: 'LIVE_DISCONNECTED',
        message: 'রিয়েল-টাইম ভয়েস সংযোগ তৈরি করা যায়নি। হাইব্রিড মোডে চেষ্টা করো।',
        retryable: true,
      });
      pcmPlayerRef.current?.stop();
      disconnectLive();
      stopMicCapture();
      activeEngineRef.current = 'none';
      setActiveEngine('none');
      setVoiceState('error');
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      const wasConnected = liveConnectedRef.current;
      liveConnectedRef.current = false;
      setLiveConnected(false);
      liveUserMsgIdRef.current = null;
      liveAssistantMsgIdRef.current = null;
      stopMicCapture();
      pcmPlayerRef.current?.stop();

      if (closedByServerNotice) return;

      if (!readyReceived && prefsRef.current.voiceEngine === 'auto' && !fallbackAttemptedRef.current) {
        fallbackAttemptedRef.current = true;
        void startHybridVoice();
        return;
      }

      if (keepAwakeRef.current && !isStandbyRef.current && navigator.onLine) {
        scheduleLiveReconnect(600);
        return;
      }

      if (wasConnected && voiceStateRef.current !== 'error') {
        activeEngineRef.current = 'none';
        setActiveEngine('none');
        setVoiceState('idle');
      } else if (!readyReceived && voiceStateRef.current !== 'error') {
        setError({
          code: 'LIVE_DISCONNECTED',
          message: 'লাইভ ভয়েস সংযোগ শুরু করার আগেই বন্ধ হয়ে গেছে। আবার চেষ্টা করো বা হাইব্রিড মোড ব্যবহার করো।',
          retryable: true,
        });
        activeEngineRef.current = 'none';
        setActiveEngine('none');
        setVoiceState('error');
      }
    };
  }, [
    acquireMicrophone,
    clearRecoveryTimers,
    disconnectLive,
    handleParsedVoiceCommand,
    scheduleHybridRestart,
    scheduleLiveReconnect,
    startHybridVoice,
    stopHybridCapture,
    stopMicCapture,
    stopPlayback,
  ]);

  useEffect(() => {
    startHybridVoiceRef.current = startHybridVoice;
  }, [startHybridVoice]);

  useEffect(() => {
    startLiveVoiceRef.current = startLiveVoice;
  }, [startLiveVoice]);

  const wakeFromStandby = useCallback(() => {
    stopWakeWordListener();
    clearRecoveryTimers();
    liveReconnectAttemptsRef.current = 0;
    hybridRestartAttemptsRef.current = 0;
    keepAwakeRef.current = true;
    isStandbyRef.current = false;
    setIsStandby(false);
    playStatusChime('wake');

    const lang = prefsRef.current.uiLanguage;
    const greet = lang === 'en' ? 'I am awake and listening!' : 'আমি জেগে উঠেছি, বলো কী সাহায্য করতে পারি!';
    setSessionNotice(greet);
    setMessages((prev) => [
      ...prev,
      {
        id: makeId('wake'),
        role: 'assistant',
        text: greet,
        intent: 'banter',
        engine: 'hybrid',
        timestamp: formatNowTime(),
      },
    ]);

    const wantLive =
      prefsRef.current.voiceEngine === 'live' ||
      (prefsRef.current.voiceEngine === 'auto' && Boolean(healthRef.current?.liveSupported));

    // Brief delay lets the wake chime start cleanly before opening the microphone
    window.setTimeout(() => {
      if (isStandbyRef.current) return;
      if (wantLive) {
        void startLiveVoice();
      } else {
        void startHybridVoice();
      }
    }, 100);
  }, [clearRecoveryTimers, startHybridVoice, startLiveVoice, stopWakeWordListener]);

  useEffect(() => {
    wakeFromStandbyRef.current = wakeFromStandby;
  }, [wakeFromStandby]);

  const togglePrimaryMic = useCallback(() => {
    if (isStandbyRef.current) {
      wakeFromStandby();
      return;
    }
    if (!navigator.onLine) {
      setError({
        code: 'NETWORK_OFFLINE',
        message: 'ইন্টারনেট সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করো।',
        retryable: true,
      });
      setVoiceState('error');
      return;
    }

    setSessionNotice(null);

    // Barge-in / interrupt when speaking in Gemini Live: stop AI audio and keep listening
    if (voiceStateRef.current === 'speaking' && liveConnectedRef.current) {
      interruptPlayback();
      return;
    }

    // Barge-in / interrupt when speaking in hybrid mode or during news briefing
    if (
      (voiceStateRef.current === 'speaking' && activeEngineRef.current !== 'gemini-live') ||
      briefingRef.current.status === 'playing' ||
      briefingRef.current.status === 'loading' ||
      briefingRef.current.status === 'paused'
    ) {
      stopNewsBriefing('stopped');
      void startHybridVoice();
      return;
    }

    // Stop active session cleanly
    if (voiceStateRef.current === 'listening' || voiceStateRef.current === 'connecting') {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        cancelRecorderUploadRef.current = false;
        mediaRecorderRef.current.stop();
        return;
      }
      stopAll();
      return;
    }

    // Start new session according to preference + real server capability
    const wantLive =
      preferences.voiceEngine === 'live' ||
      (preferences.voiceEngine === 'auto' && Boolean(health?.liveSupported));

    if (wantLive) {
      void startLiveVoice();
    } else {
      void startHybridVoice();
    }
  }, [
    health?.liveSupported,
    interruptPlayback,
    preferences.voiceEngine,
    startHybridVoice,
    startLiveVoice,
    stopAll,
    stopNewsBriefing,
    wakeFromStandby,
  ]);

  const clearConversation = useCallback(() => {
    setMessages([]);
    setLastIntent(null);
    setLiveTranscript('');
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    if (voiceStateRef.current === 'error') {
      setVoiceState('idle');
    }
  }, []);

  const clearNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const pushAssistantAnnouncement = useCallback(
    (text: string, intent: DetectedIntent) => {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('ann'),
          role: 'assistant',
          text,
          intent,
          engine: 'hybrid',
          timestamp: formatNowTime(),
        },
      ]);
    },
    []
  );

  return {
    voiceState,
    activeEngine,
    liveConnected,
    sessionSeconds,
    sessionNotice,
    clearNotice,
    isOnline,
    micPermission,
    isMuted,
    setIsMuted,
    liveTranscript,
    messages,
    lastIntent,
    error,
    audioLevel,
    waveformBins,
    briefing,
    isStandby,
    wakeWordSupported,
    wakeWordListening,
    voiceHistoryCount,
    enterStandby,
    wakeFromStandby,
    switchVoiceRandom,
    switchVoicePrevious,
    togglePrimaryMic,
    startHybridVoice,
    startNewsBriefing,
    pauseNewsBriefing,
    resumeNewsBriefing,
    stopNewsBriefing,
    nextNewsBriefingItem,
    interruptPlayback,
    stopPlayback,
    stopAll,
    sendTextTurn,
    speakText,
    clearConversation,
    clearError,
    pushAssistantAnnouncement,
    setLivePendingRecipient,
    setError,
  };
}
