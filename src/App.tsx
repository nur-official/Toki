import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Gamepad2,
  Globe,
  Info,
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Moon,
  Newspaper,
  Pause,
  PhoneOff,
  Play,
  Radio,
  Shuffle,
  Sparkles,
  Square,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatBriefingCounterBn } from './utils/speechText';
import { ErrorBanner } from './components/ErrorBanner';
import { Header } from './components/Header';
import { MessageNotificationPopup } from './components/MessageNotificationPopup';
import { MusicPlayerBar } from './components/MusicPlayerBar';
import { OpeningSplash } from './components/OpeningSplash';
import { TokiLogo } from './components/TokiLogo';
import { TranscriptPanel } from './components/TranscriptPanel';
import { VoiceOrb } from './components/VoiceOrb';
import { WaveformBar } from './components/WaveformBar';
import type { ExternalWebSearchRequest } from './components/WebSearchPanel';
import type { OpenConversationRequest } from './components/voice-connect/VoiceConnectView';
import { useMusicPlayer } from './hooks/useMusicPlayer';
import { useVoiceEngine } from './hooks/useVoiceEngine';
import { useWhatsAppBridge } from './hooks/useWhatsAppBridge';
import type {
  ConnectVoiceBridge,
  GlobalMessageNotification,
  VoiceConnectFriendSummary,
} from './types/connectBridge';

const NewsBriefPanel = lazy(() =>
  import('./components/NewsBriefPanel').then((m) => ({ default: m.NewsBriefPanel }))
);
const WebSearchPanel = lazy(() =>
  import('./components/WebSearchPanel').then((m) => ({ default: m.WebSearchPanel }))
);
const SettingsDrawer = lazy(() =>
  import('./components/SettingsDrawer').then((m) => ({ default: m.SettingsDrawer }))
);
const VoiceConnectView = lazy(() =>
  import('./components/voice-connect/VoiceConnectView').then((m) => ({ default: m.VoiceConnectView }))
);
const CompanionHub = lazy(() =>
  import('./components/CompanionHub').then((m) => ({ default: m.CompanionHub }))
);
const GamesHub = lazy(() =>
  import('./components/GamesHub').then((m) => ({ default: m.GamesHub }))
);
const RoomsHub = lazy(() =>
  import('./components/RoomsHub').then((m) => ({ default: m.RoomsHub }))
);
const WhatsAppHub = lazy(() =>
  import('./components/WhatsAppHub').then((m) => ({ default: m.WhatsAppHub }))
);
import type {
  AgentMode,
  AiPersonality,
  AppSection,
  DetectedIntent,
  NewsBriefPayload,
  ServerHealth,
  UserMood,
  UserPreferences,
  WebSearchResult,
} from './types/toki';
import {
  loadCompanionState,
  saveCompanionState,
  touchDailyStreak,
  type CompanionState,
} from './utils/companionStore';
import { UI_COPY } from './utils/i18n';
import { loadPreferences, savePreferences } from './utils/preferences';
import {
  findMatchingFriend,
  isCancelPhrase,
  type VoiceCommand,
} from './utils/voiceCommands';

function formatSessionTimer(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function App() {
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());
  const [mode, setMode] = useState<AgentMode>(preferences.defaultMode);
  const [activeTab, setActiveTab] = useState<'transcript' | 'news' | 'web'>('transcript');
  const [inviteCode] = useState<string | null>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('invite');
      return code ? code.trim().toUpperCase() : null;
    } catch {
      return null;
    }
  });
  const [roomInviteCode] = useState<string | null>(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('room');
      return code ? code.trim().toUpperCase() : null;
    } catch {
      return null;
    }
  });
  const [companionState, setCompanionState] = useState<CompanionState>(() => loadCompanionState());
  const updateCompanionState = useCallback((updater: (prev: CompanionState) => CompanionState) => {
    setCompanionState((prev) => {
      const next = updater(prev);
      saveCompanionState(next);
      return next;
    });
  }, []);
  const [mobileView, setMobileView] = useState<AppSection>(() =>
    inviteCode ? 'connect' : roomInviteCode ? 'rooms' : 'voice'
  );
  const [connectMounted, setConnectMounted] = useState<boolean>(() => {
    if (inviteCode) return true;
    try {
      return localStorage.getItem('toki_vc_signed_in') === '1';
    } catch {
      return false;
    }
  });
  const [connectUnreadCount, setConnectUnreadCount] = useState(0);
  const [connectNotification, setConnectNotification] = useState<GlobalMessageNotification | null>(null);
  const [openConvRequest, setOpenConvRequest] = useState<OpenConversationRequest | null>(null);
  const [connectSubtabReq, setConnectSubtabReq] = useState<{
    tab: 'home' | 'friends' | 'settings';
    triggerId: number;
  } | null>(null);
  const [pendingMsgRecipient, setPendingMsgRecipient] = useState<VoiceConnectFriendSummary | null>(null);
  const pendingMsgRecipientRef = useRef<VoiceConnectFriendSummary | null>(null);
  const pendingMsgTimerRef = useRef<number | null>(null);
  const connectBridgeRef = useRef<ConnectVoiceBridge | null>(null);
  const connectNotificationRef = useRef<GlobalMessageNotification | null>(null);
  const [assistantMutedMirror, setAssistantMutedMirror] = useState(false);
  const [assistantDuckMirror, setAssistantDuckMirror] = useState(false);
  const [volumeToast, setVolumeToast] = useState<{ pct: number; muted: boolean } | null>(null);
  const volumeToastTimerRef = useRef<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [news, setNews] = useState<NewsBriefPayload | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);
  const [newsError, setNewsError] = useState<string | null>(null);
  const [externalSearch, setExternalSearch] = useState<ExternalWebSearchRequest | null>(null);
  const [voiceSearchResult, setVoiceSearchResult] = useState<WebSearchResult | null>(null);
  const [voiceSearchLoading, setVoiceSearchLoading] = useState(false);
  const [voiceSearchError, setVoiceSearchError] = useState<string | null>(null);
  const [pendingPlayNews, setPendingPlayNews] = useState(false);
  const speakAfterSearchRef = useRef<(text: string) => void>(() => {});
  const startVoiceListenAfterPromptRef = useRef<(text: string, shouldListen: boolean) => Promise<void>>(
    async () => {}
  );
  const speakStatusRef = useRef<(text: string) => Promise<void>>(async () => {});
  const setLivePendingRecipientRef = useRef<(name: string | null) => void>(() => {});

  const clearPendingRecipient = useCallback(() => {
    pendingMsgRecipientRef.current = null;
    setPendingMsgRecipient(null);
    setLivePendingRecipientRef.current(null);
    if (pendingMsgTimerRef.current !== null) {
      window.clearTimeout(pendingMsgTimerRef.current);
      pendingMsgTimerRef.current = null;
    }
  }, []);

  const handleBridgeChange = useCallback((bridge: ConnectVoiceBridge) => {
    connectBridgeRef.current = bridge;
  }, []);

  const handleClearOpenConvRequest = useCallback(() => {
    setOpenConvRequest(null);
  }, []);

  const handleClearConnectSubtabReq = useCallback(() => {
    setConnectSubtabReq(null);
  }, []);

  useEffect(() => {
    connectNotificationRef.current = connectNotification;
  }, [connectNotification]);

  const music = useMusicPlayer({
    volume: preferences.volume ?? 0.85,
    isMuted: assistantMutedMirror,
    duckAudio: assistantDuckMirror,
  });
  const musicRef = useRef(music);
  useEffect(() => {
    musicRef.current = music;
  }, [music]);

  const showVolumeToast = useCallback((pct: number, muted: boolean) => {
    setVolumeToast({ pct, muted });
    if (volumeToastTimerRef.current !== null) {
      window.clearTimeout(volumeToastTimerRef.current);
    }
    volumeToastTimerRef.current = window.setTimeout(() => {
      setVolumeToast(null);
      volumeToastTimerRef.current = null;
    }, 2200);
  }, []);

  const preferencesRef = useRef(preferences);
  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  const voiceActionsRef = useRef<{
    setMuted: (m: boolean) => void;
    clearChat: () => void;
    nextNews: () => void;
    switchVoiceRandom: () => void;
    switchVoicePrevious: () => void;
    enterStandby: () => void;
  }>({
    setMuted: () => {},
    clearChat: () => {},
    nextNews: () => {},
    switchVoiceRandom: () => {},
    switchVoicePrevious: () => {},
    enterStandby: () => {},
  });

  const applyVolumeLevel = useCallback(
    (nextRatio: number) => {
      const clamped = Math.max(0, Math.min(1, nextRatio));
      setPreferences((prev) => {
        const next: UserPreferences = { ...prev, volume: clamped };
        savePreferences(next);
        return next;
      });
      if (clamped > 0 && assistantMutedMirror) {
        voiceActionsRef.current.setMuted(false);
      }
      showVolumeToast(Math.round(clamped * 100), clamped === 0);
      return Math.round(clamped * 100);
    },
    [assistantMutedMirror, showVolumeToast]
  );

  const handleOpenNotification = useCallback((notif: GlobalMessageNotification) => {
    setConnectNotification(null);
    setConnectMounted(true);
    setMobileView('connect');
    setOpenConvRequest({
      conversationId: notif.conversationId,
      triggerId: `${notif.id}-${Date.now()}`,
      speakLatest: true,
    });
  }, []);

  const handleStartVoiceMessageTo = useCallback(
    async (friend: VoiceConnectFriendSummary, options?: { fromLiveTool?: boolean }) => {
      clearPendingRecipient();
      pendingMsgRecipientRef.current = friend;
      setPendingMsgRecipient(friend);
      setLivePendingRecipientRef.current(friend.displayName);
      pendingMsgTimerRef.current = window.setTimeout(() => {
        pendingMsgRecipientRef.current = null;
        setPendingMsgRecipient(null);
        setLivePendingRecipientRef.current(null);
        pendingMsgTimerRef.current = null;
      }, 60_000);

      const prompt =
        uiLanguageRef.current === 'bn'
          ? `প্রস্তুত! ${friend.displayName}-কে কী মেসেজ পাঠাব?`
          : `Ready! What message would you like to send to ${friend.displayName}?`;
      if (options?.fromLiveTool) {
        await startVoiceListenAfterPromptRef.current(prompt, false);
        return;
      }
      await startVoiceListenAfterPromptRef.current(prompt, true);
    },
    [clearPendingRecipient]
  );

  const sendDirectMessageAndConfirm = useCallback(
    async (friend: VoiceConnectFriendSummary, rawMessage: string) => {
      const clean = rawMessage.trim();
      const bridge = connectBridgeRef.current;
      if (!bridge?.isSignedIn) {
        setConnectMounted(true);
        setMobileView('connect');
        const msg =
          uiLanguageRef.current === 'bn'
            ? 'মেসেজ পাঠাতে আগে Connect-এ সাইন ইন করো।'
            : 'Please sign in to Connect first before sending messages.';
        await speakStatusRef.current(msg);
        return;
      }
      if (!clean) return;
      try {
        await bridge.sendMessageToFriend(friend.friendshipId, clean);
        const confirm =
          uiLanguageRef.current === 'bn'
            ? `${friend.displayName}-কে পাঠানো হয়েছে: ${clean}`
            : `Sent to ${friend.displayName}: ${clean}`;
        await speakStatusRef.current(confirm);
      } catch (err) {
        const errText =
          err instanceof Error
            ? err.message
            : uiLanguageRef.current === 'bn'
              ? 'মেসেজ পাঠানো যায়নি।'
              : 'Could not send the message.';
        await speakStatusRef.current(errText);
      }
    },
    []
  );

  const handleInterceptUtterance = useCallback(
    (rawText: string): boolean => {
      const target = pendingMsgRecipientRef.current;
      if (!target) return false;

      if (isCancelPhrase(rawText)) {
        clearPendingRecipient();
        const msg =
          uiLanguageRef.current === 'bn'
            ? 'বাতিল করা হয়েছে। কোনো মেসেজ পাঠানো হয়নি।'
            : 'Cancelled. No message was sent.';
        void speakStatusRef.current(msg);
        return true;
      }

      clearPendingRecipient();
      void sendDirectMessageAndConfirm(target, rawText);
      return true;
    },
    [clearPendingRecipient, sendDirectMessageAndConfirm]
  );

  useEffect(() => {
    return () => {
      if (pendingMsgTimerRef.current !== null) {
        window.clearTimeout(pendingMsgTimerRef.current);
      }
      if (volumeToastTimerRef.current !== null) {
        window.clearTimeout(volumeToastTimerRef.current);
      }
    };
  }, []);

  const uiLanguage = preferences.uiLanguage;
  const uiLanguageRef = useRef(uiLanguage);
  useEffect(() => {
    uiLanguageRef.current = uiLanguage;
  }, [uiLanguage]);
  const copy = UI_COPY[uiLanguage];

  const modeOptions = useMemo(
    () => [
      { id: 'auto' as AgentMode, label: copy.modes.auto.label, hint: copy.modes.auto.hint },
      { id: 'news' as AgentMode, label: copy.modes.news.label, hint: copy.modes.news.hint },
      { id: 'banter' as AgentMode, label: copy.modes.banter.label, hint: copy.modes.banter.hint },
    ],
    [copy]
  );

  const handleUpdatePreferences = useCallback((next: UserPreferences) => {
    setPreferences(next);
    savePreferences(next);
  }, []);

  const handleToggleLanguage = useCallback(() => {
    setPreferences((prev) => {
      const next: UserPreferences = {
        ...prev,
        uiLanguage: prev.uiLanguage === 'bn' ? 'en' : 'bn',
      };
      savePreferences(next);
      return next;
    });
  }, []);

  const fetchNews = useCallback(
    async (forceRefresh = false, sourcesOverride?: string[]) => {
      setNewsLoading(true);
      setNewsError(null);
      try {
        const sources = (sourcesOverride ?? preferences.enabledSources).join(',');
        const qs = new URLSearchParams();
        if (forceRefresh) qs.set('refresh', '1');
        if (sources) qs.set('sources', sources);
        const res = await fetch(`/api/news?${qs.toString()}`);
        const data = (await res.json().catch(() => ({}))) as NewsBriefPayload & {
          message?: string;
        };
        if (!res.ok) {
          throw new Error(data.message || 'Could not load news feed.');
        }
        setNews(data);
      } catch (err) {
        setNewsError(
          err instanceof Error
            ? err.message
            : uiLanguageRef.current === 'en'
              ? 'Bangladesh news feed is temporarily unavailable. Please try again shortly.'
              : 'বাংলাদেশের নিউজ ফিড এখন পাওয়া যাচ্ছে না। একটু পর চেষ্টা করো।'
        );
      } finally {
        setNewsLoading(false);
      }
    },
    [preferences.enabledSources]
  );

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: ServerHealth | null) => {
        if (active && data) {
          setHealth(data);
        }
      })
      .catch(() => {
        // Offline or server still booting
      });

    void fetchNews(false);
    return () => {
      active = false;
    };
  }, [fetchNews]);

  const handleDetectedIntent = useCallback(
    (intent: DetectedIntent, newsUpdated?: boolean) => {
      if (intent === 'news') {
        setActiveTab('news');
        if (newsUpdated) {
          void fetchNews(false);
        }
      }
    },
    [fetchNews]
  );

  const handleChangeVoicePersona = useCallback(
    (persona: UserPreferences['voicePersona']) => {
      setPreferences((prev) => {
        const next: UserPreferences = { ...prev, voicePersona: persona };
        savePreferences(next);
        return next;
      });
    },
    []
  );

  const handleLiveWebSearchResult = useCallback((result: WebSearchResult) => {
    setActiveTab('web');
    setMobileView('web');
    setVoiceSearchLoading(false);
    setVoiceSearchError(null);
    setVoiceSearchResult(result);
    setExternalSearch(null);
  }, []);

  const executeVoiceWebSearch = useCallback(async (query: string) => {
    const clean = query.trim();
    if (clean.length < 2) return;
    setActiveTab('web');
    setMobileView('web');
    setExternalSearch(null);
    setVoiceSearchLoading(true);
    setVoiceSearchError(null);

    try {
      const res = await fetch('/api/web-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: clean,
          language: uiLanguageRef.current,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as WebSearchResult & {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(data.message || UI_COPY[uiLanguageRef.current].webSearch.errorFallback);
      }
      setVoiceSearchResult(data);
      if (data.summary) {
        speakAfterSearchRef.current(data.summary);
      }
    } catch (err) {
      setVoiceSearchError(
        err instanceof Error
          ? err.message
          : UI_COPY[uiLanguageRef.current].webSearch.errorFallback
      );
    } finally {
      setVoiceSearchLoading(false);
    }
  }, []);

  const handleVoiceCommand = useCallback(
    (cmd: VoiceCommand): boolean => {
      if (cmd.type === 'send_message') {
        setConnectMounted(true);
        const bridge = connectBridgeRef.current;
        if (!bridge?.isSignedIn) {
          setMobileView('connect');
          void speakStatusRef.current(
            uiLanguageRef.current === 'bn'
              ? 'মেসেজ পাঠাতে আগে Connect-এ সাইন ইন করো।'
              : 'Please sign in to Connect first so I can send messages to your friends.'
          );
          return true;
        }
        if (bridge.friends.length === 0) {
          setMobileView('connect');
          void speakStatusRef.current(
            uiLanguageRef.current === 'bn'
              ? 'তোমার কোনো বন্ধু এখনো যুক্ত নেই। আগে একজন বন্ধু যোগ করো।'
              : "You don't have any connected friends yet. Add a friend first."
          );
          return true;
        }
        const match = findMatchingFriend(cmd.recipient, bridge.friends);
        if (!match) {
          const names = bridge.friends.map((f) => f.displayName).join(', ');
          void speakStatusRef.current(
            uiLanguageRef.current === 'bn'
              ? `${cmd.recipient} নামে কোনো বন্ধু পাওয়া যায়নি। তোমার বন্ধুরা হলো: ${names}`
              : `I couldn't find ${cmd.recipient} in your connected friends. Your friends are ${names}.`
          );
          return true;
        }
        if (cmd.message && cmd.message.trim().length > 0) {
          void sendDirectMessageAndConfirm(match, cmd.message);
        } else {
          void handleStartVoiceMessageTo(match);
        }
        return true;
      }
      if (cmd.type === 'web_search') {
        void executeVoiceWebSearch(cmd.query);
        return true;
      }
      if (cmd.type === 'play_music') {
        void musicRef.current.playQuery(cmd.query).then((res) => {
          if (res.ok && res.track) {
            void speakStatusRef.current(
              uiLanguageRef.current === 'bn'
                ? `${res.track.title} বাজানো হচ্ছে।`
                : `Playing ${res.track.title} by ${res.track.artist}.`
            );
          } else if (res.error) {
            void speakStatusRef.current(res.error);
          }
        });
        return true;
      }
      if (cmd.type === 'music_pause') {
        musicRef.current.pause();
        return true;
      }
      if (cmd.type === 'music_resume') {
        void musicRef.current.resume();
        return true;
      }
      if (cmd.type === 'music_stop') {
        musicRef.current.stop();
        return true;
      }
      if (cmd.type === 'music_next') {
        void musicRef.current.next();
        return true;
      }
      if (cmd.type === 'music_previous') {
        void musicRef.current.previous();
        return true;
      }
      if (cmd.type === 'volume_up') {
        const nextPct = applyVolumeLevel((preferencesRef.current.volume ?? 0.85) + 0.15);
        void speakStatusRef.current(
          uiLanguageRef.current === 'bn' ? `ভলিউম ${nextPct} শতাংশ।` : `Volume ${nextPct} percent.`
        );
        return true;
      }
      if (cmd.type === 'volume_down') {
        const nextPct = applyVolumeLevel((preferencesRef.current.volume ?? 0.85) - 0.15);
        void speakStatusRef.current(
          uiLanguageRef.current === 'bn' ? `ভলিউম ${nextPct} শতাংশ।` : `Volume ${nextPct} percent.`
        );
        return true;
      }
      if (cmd.type === 'volume_set') {
        const nextPct = applyVolumeLevel(cmd.level / 100);
        void speakStatusRef.current(
          uiLanguageRef.current === 'bn' ? `ভলিউম ${nextPct} শতাংশ।` : `Volume set to ${nextPct} percent.`
        );
        return true;
      }
      if (cmd.type === 'set_mode') {
        setMode(cmd.mode);
        setPreferences((prev) => {
          const next: UserPreferences = { ...prev, defaultMode: cmd.mode };
          savePreferences(next);
          return next;
        });
        if (cmd.mode === 'news') {
          setActiveTab('news');
          if (!news) void fetchNews(false);
        } else if (cmd.mode === 'banter') {
          setActiveTab('transcript');
        }
        return true;
      }
      if (cmd.type === 'open_settings') {
        setSettingsOpen(true);
        return true;
      }
      if (cmd.type === 'close_settings') {
        setSettingsOpen(false);
        return true;
      }
      if (cmd.type === 'refresh_news') {
        setActiveTab('news');
        setMobileView('news');
        void fetchNews(true);
        return true;
      }
      if (cmd.type === 'news_next') {
        voiceActionsRef.current.nextNews();
        return true;
      }
      if (cmd.type === 'clear_chat') {
        voiceActionsRef.current.clearChat();
        return true;
      }
      if (cmd.type === 'read_notification') {
        const notif = connectNotificationRef.current;
        if (notif) {
          handleOpenNotification(notif);
        } else {
          setConnectMounted(true);
          setMobileView('connect');
          setConnectSubtabReq({ tab: 'home', triggerId: Date.now() });
        }
        return true;
      }
      if (cmd.type === 'open_connect_subtab') {
        setConnectMounted(true);
        setMobileView('connect');
        setConnectSubtabReq({ tab: cmd.subtab, triggerId: Date.now() });
        return true;
      }
      if (cmd.type === 'copy_toki_id') {
        const id = connectBridgeRef.current?.tokiId;
        if (id && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(id);
          void speakStatusRef.current(
            uiLanguageRef.current === 'bn'
              ? `তোমার Toki ID কপি করা হয়েছে: ${id}`
              : `Copied your Toki ID: ${id}`
          );
        } else {
          setConnectMounted(true);
          setMobileView('connect');
          void speakStatusRef.current(
            uiLanguageRef.current === 'bn'
              ? 'Toki ID পেতে Connect-এ সাইন ইন করো।'
              : 'Please sign in to Connect first to copy your Toki ID.'
          );
        }
        return true;
      }
      if (cmd.type === 'open_tab') {
        if (cmd.tab === 'connect') setConnectMounted(true);
        setMobileView(cmd.tab);
        if (cmd.tab === 'news') {
          setActiveTab('news');
          if (!news) void fetchNews(false);
        } else if (cmd.tab === 'transcript') {
          setActiveTab('transcript');
        } else if (cmd.tab === 'web') {
          setActiveTab('web');
        }
        return true;
      }
      if (cmd.type === 'play_news') {
        setActiveTab('news');
        setMobileView('news');
        if (!news) {
          void fetchNews(false);
        }
        setPendingPlayNews(true);
        return true;
      }
      if (cmd.type === 'set_language') {
        setPreferences((prev) => {
          const next: UserPreferences = { ...prev, uiLanguage: cmd.language };
          savePreferences(next);
          return next;
        });
        return true;
      }
      return false;
    },
    [
      applyVolumeLevel,
      executeVoiceWebSearch,
      fetchNews,
      handleOpenNotification,
      handleStartVoiceMessageTo,
      news,
      sendDirectMessageAndConfirm,
    ]
  );

  const handleLiveSendFriendMessage = useCallback(
    async (payload: {
      callId: string;
      recipient: string;
      message?: string;
    }): Promise<Record<string, unknown>> => {
      setConnectMounted(true);
      const bridge = connectBridgeRef.current;
      if (!bridge?.isSignedIn) {
        setMobileView('connect');
        return {
          status: 'error',
          instruction:
            uiLanguageRef.current === 'bn'
              ? 'সংক্ষেপে বলো: মেসেজ পাঠাতে আগে Connect-এ সাইন ইন করতে হবে।'
              : 'Say briefly in one short sentence: Please sign in to Connect first before sending messages.',
        };
      }
      if (bridge.friends.length === 0) {
        setMobileView('connect');
        return {
          status: 'error',
          instruction:
            uiLanguageRef.current === 'bn'
              ? 'সংক্ষেপে বলো: এখনো কোনো বন্ধু যুক্ত নেই, আগে বন্ধু যোগ করতে হবে।'
              : 'Say briefly in one short sentence: You have no connected friends yet. Please add a friend first.',
        };
      }

      const match = findMatchingFriend(payload.recipient, bridge.friends);
      if (!match) {
        const names = bridge.friends.map((f) => f.displayName).join(', ');
        return {
          status: 'error',
          instruction:
            uiLanguageRef.current === 'bn'
              ? `সংক্ষেপে বলো: ${payload.recipient} নামে কোনো বন্ধু পাওয়া যায়নি। তোমার বন্ধুরা হলো: ${names}।`
              : `Say briefly: I couldn't find ${payload.recipient} in your friends. Your friends are ${names}.`,
        };
      }

      const cleanMsg = payload.message?.trim() || '';
      if (cleanMsg) {
        clearPendingRecipient();
        try {
          await bridge.sendMessageToFriend(match.friendshipId, cleanMsg);
          return {
            status: 'sent',
            recipient: match.displayName,
            message: cleanMsg,
            instruction:
              uiLanguageRef.current === 'bn'
                ? `এক বাক্যে নিশ্চিত করো: ${match.displayName}-কে মেসেজ পাঠানো হয়েছে।`
                : `Confirm briefly in one short sentence that the message was sent to ${match.displayName}.`,
          };
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Unknown error';
          return {
            status: 'error',
            instruction:
              uiLanguageRef.current === 'bn'
                ? `সংক্ষেপে বলো যে মেসেজ পাঠানো যায়নি: ${reason}`
                : `Say briefly that the message could not be sent: ${reason}`,
          };
        }
      }

      void handleStartVoiceMessageTo(match, { fromLiveTool: true });
      return {
        status: 'ready',
        recipient: match.displayName,
        instruction:
          uiLanguageRef.current === 'bn'
            ? `একটি ছোট বাক্যে বলো: প্রস্তুত! ${match.displayName}-কে কী মেসেজ পাঠাব?`
            : `Say briefly in one short sentence: Ready! What message would you like to send to ${match.displayName}?`,
      };
    },
    [clearPendingRecipient, handleStartVoiceMessageTo]
  );

  const handleLiveAppControlTool = useCallback(
    async (payload: {
      callId: string;
      tool: 'control_music' | 'control_sound' | 'control_app';
      args: Record<string, unknown>;
    }): Promise<Record<string, unknown>> => {
      const { tool, args } = payload;
      const action = typeof args.action === 'string' ? args.action : '';

      if (tool === 'control_music') {
        if (action === 'play') {
          const query = typeof args.query === 'string' && args.query.trim() ? args.query.trim() : 'music';
          const res = await musicRef.current.playQuery(query);
          return res.ok && res.track
            ? {
                status: 'playing',
                title: res.track.title,
                artist: res.track.artist,
                instruction: `Confirm briefly in one short sentence that you are playing ${res.track.title} by ${res.track.artist}.`,
              }
            : {
                status: 'error',
                instruction: `Say briefly that you could not find music for ${query}.`,
              };
        }
        if (action === 'pause') {
          musicRef.current.pause();
          return { status: 'paused', instruction: 'Confirm briefly that music is paused.' };
        }
        if (action === 'resume') {
          await musicRef.current.resume();
          return { status: 'playing', instruction: 'Confirm briefly that music resumed.' };
        }
        if (action === 'stop') {
          musicRef.current.stop();
          return { status: 'stopped', instruction: 'Confirm briefly that music stopped.' };
        }
        if (action === 'next') {
          const track = await musicRef.current.next();
          return {
            status: 'ok',
            instruction: track
              ? `Say briefly: Playing next, ${track.title}.`
              : 'Say briefly there is no next track queued.',
          };
        }
        if (action === 'previous') {
          const track = await musicRef.current.previous();
          return {
            status: 'ok',
            instruction: track
              ? `Say briefly: Playing previous, ${track.title}.`
              : 'Say briefly there is no previous track queued.',
          };
        }
      }

      if (tool === 'control_sound') {
        if (action === 'up') {
          const pct = applyVolumeLevel((preferencesRef.current.volume ?? 0.85) + 0.15);
          return { status: 'ok', volume: pct, instruction: `Say briefly: Volume ${pct} percent.` };
        }
        if (action === 'down') {
          const pct = applyVolumeLevel((preferencesRef.current.volume ?? 0.85) - 0.15);
          return { status: 'ok', volume: pct, instruction: `Say briefly: Volume ${pct} percent.` };
        }
        if (action === 'set') {
          const lvl = typeof args.level === 'number' ? args.level : 50;
          const pct = applyVolumeLevel(lvl / 100);
          return { status: 'ok', volume: pct, instruction: `Say briefly: Volume set to ${pct} percent.` };
        }
        if (action === 'mute') {
          voiceActionsRef.current.setMuted(true);
          showVolumeToast(Math.round((preferencesRef.current.volume ?? 0.85) * 100), true);
          return { status: 'muted', instruction: 'Say briefly: Audio muted.' };
        }
        if (action === 'unmute') {
          voiceActionsRef.current.setMuted(false);
          showVolumeToast(Math.round((preferencesRef.current.volume ?? 0.85) * 100), false);
          return { status: 'unmuted', instruction: 'Say briefly: Audio unmuted.' };
        }
      }

      if (tool === 'control_app') {
        const value = typeof args.value === 'string' ? args.value : '';
        if (action === 'open_tab' && ['voice', 'transcript', 'news', 'web', 'connect'].includes(value)) {
          handleVoiceCommand({ type: 'open_tab', tab: value as 'voice' | 'transcript' | 'news' | 'web' | 'connect' });
        } else if (action === 'set_mode' && ['auto', 'news', 'banter'].includes(value)) {
          handleVoiceCommand({ type: 'set_mode', mode: value as 'auto' | 'news' | 'banter' });
        } else if (action === 'set_language' && (value === 'en' || value === 'bn')) {
          handleVoiceCommand({ type: 'set_language', language: value });
        } else if (action === 'open_settings') {
          handleVoiceCommand({ type: 'open_settings' });
        } else if (action === 'close_settings') {
          handleVoiceCommand({ type: 'close_settings' });
        } else if (action === 'play_news') {
          handleVoiceCommand({ type: 'play_news' });
          return {
            status: 'ok',
            instruction: 'Stay completely silent. Toki AI news reader is taking over immediately.',
          };
        } else if (action === 'refresh_news') {
          handleVoiceCommand({ type: 'refresh_news' });
        } else if (action === 'news_next') {
          handleVoiceCommand({ type: 'news_next' });
          return {
            status: 'ok',
            instruction: 'Stay completely silent while Toki AI reads the next headline.',
          };
        } else if (action === 'clear_chat') {
          handleVoiceCommand({ type: 'clear_chat' });
        } else if (action === 'read_notification') {
          handleVoiceCommand({ type: 'read_notification' });
        } else if (action === 'open_friends') {
          handleVoiceCommand({ type: 'open_connect_subtab', subtab: 'friends' });
        } else if (action === 'open_connect_settings') {
          handleVoiceCommand({ type: 'open_connect_subtab', subtab: 'settings' });
        } else if (action === 'copy_toki_id') {
          handleVoiceCommand({ type: 'copy_toki_id' });
        } else if (action === 'change_voice_random') {
          voiceActionsRef.current.switchVoiceRandom();
        } else if (action === 'change_voice_previous') {
          voiceActionsRef.current.switchVoicePrevious();
        } else if (action === 'sleep') {
          voiceActionsRef.current.enterStandby();
        }
        return { status: 'ok', instruction: 'Confirm briefly in one short sentence.' };
      }

      return { status: 'ok' };
    },
    [applyVolumeLevel, handleVoiceCommand, showVolumeToast]
  );

  const voice = useVoiceEngine({
    mode,
    preferences,
    health,
    startInStandby: true,
    onDetectedIntent: handleDetectedIntent,
    onChangeVoicePersona: handleChangeVoicePersona,
    onVoiceCommand: handleVoiceCommand,
    onInterceptUtterance: handleInterceptUtterance,
    onLiveWebSearchResult: handleLiveWebSearchResult,
    onLiveSendFriendMessage: handleLiveSendFriendMessage,
    onLiveAppControlTool: handleLiveAppControlTool,
  });

  // Duck music ONLY while Toki is actively speaking — never crush music volume while listening or idle
  const isAssistantDucking = voice.voiceState === 'speaking';

  useEffect(() => {
    setAssistantMutedMirror((prev) => (prev === voice.isMuted ? prev : voice.isMuted));
  }, [voice.isMuted]);

  useEffect(() => {
    setAssistantDuckMirror((prev) => (prev === isAssistantDucking ? prev : isAssistantDucking));
  }, [isAssistantDucking]);

  useEffect(() => {
    voiceActionsRef.current = {
      setMuted: voice.setIsMuted,
      clearChat: voice.clearConversation,
      nextNews: voice.nextNewsBriefingItem,
      switchVoiceRandom: () => void voice.switchVoiceRandom(),
      switchVoicePrevious: () => void voice.switchVoicePrevious(),
      enterStandby: () => voice.enterStandby(),
    };
  });

  useEffect(() => {
    setLivePendingRecipientRef.current = voice.setLivePendingRecipient;
    speakAfterSearchRef.current = (text: string) => {
      void voice.speakText(text, 'news');
    };
    speakStatusRef.current = async (text: string) => {
      voice.pushAssistantAnnouncement(text, 'banter');
      if (voice.liveConnected) {
        return;
      }
      await voice.speakText(text, 'banter');
    };
    startVoiceListenAfterPromptRef.current = async (text: string, shouldListen: boolean) => {
      voice.pushAssistantAnnouncement(text, 'banter');
      if (!shouldListen) {
        return;
      }
      await voice.speakText(text, 'banter', {
        onDone: () => {
          if (pendingMsgRecipientRef.current && !voice.liveConnected) {
            void voice.startHybridVoice();
          }
        },
      });
    };
  }, [voice]);

  const handleRemoteWhatsAppWake = useCallback(() => {
    voice.wakeFromStandby();
  }, [voice]);

  const handleRemoteWhatsAppVoiceCommand = useCallback(
    (cmd: VoiceCommand, rawText: string) => {
      if (cmd.type === 'sleep') {
        voice.enterStandby(rawText);
        return;
      }
      if (cmd.type === 'mute') {
        voice.setIsMuted(true);
        showVolumeToast(Math.round((preferencesRef.current.volume ?? 0.85) * 100), true);
        return;
      }
      if (cmd.type === 'unmute') {
        voice.setIsMuted(false);
        showVolumeToast(Math.round((preferencesRef.current.volume ?? 0.85) * 100), false);
        return;
      }
      if (cmd.type === 'pause') {
        if (voice.briefing.status === 'playing') {
          voice.pauseNewsBriefing();
        } else {
          musicRef.current.pause();
          voice.interruptPlayback();
        }
        return;
      }
      if (cmd.type === 'resume') {
        if (voice.briefing.status === 'paused') {
          voice.resumeNewsBriefing();
        } else {
          void musicRef.current.resume();
        }
        return;
      }
      if (cmd.type === 'stop_audio') {
        musicRef.current.stop();
        voice.interruptPlayback();
        return;
      }
      if (cmd.type === 'voice_random') {
        void voice.switchVoiceRandom(rawText);
        return;
      }
      if (cmd.type === 'voice_previous') {
        void voice.switchVoicePrevious(rawText);
        return;
      }
      if (cmd.type === 'clear_chat') {
        voice.clearConversation();
        return;
      }
      handleVoiceCommand(cmd);
    },
    [handleVoiceCommand, showVolumeToast, voice]
  );

  const handleRemoteWhatsAppChat = useCallback(
    (payload: { text: string; reply: string; speak: boolean; source: 'whatsapp' | 'tester' }) => {
      const label = payload.source === 'whatsapp' ? 'WhatsApp' : 'WhatsApp Test';
      const summary = `${label}: "${payload.text}"\n${payload.reply}`;
      voice.pushAssistantAnnouncement(summary, 'banter');
      if (payload.speak && !voice.isMuted) {
        void voice.speakText(payload.reply, 'banter');
      }
    },
    [voice]
  );

  const whatsappDeviceStatus = useMemo(
    () => ({
      isPlaying: music.isPlaying,
      trackTitle: music.currentTrack?.title ?? null,
      trackArtist: music.currentTrack?.artist ?? null,
      volume: Math.round((preferences.volume ?? 0.85) * 100),
      isMuted: voice.isMuted,
      isStandby: voice.isStandby,
      mode,
      uiLanguage,
      personality: preferences.aiPersonality ?? 'chill',
      mood: preferences.currentMood ?? null,
    }),
    [
      mode,
      music.currentTrack?.artist,
      music.currentTrack?.title,
      music.isPlaying,
      preferences.aiPersonality,
      preferences.currentMood,
      preferences.volume,
      uiLanguage,
      voice.isMuted,
      voice.isStandby,
    ]
  );

  const whatsapp = useWhatsAppBridge({
    deviceStatus: whatsappDeviceStatus,
    onRemoteWake: handleRemoteWhatsAppWake,
    onRemoteVoiceCommand: handleRemoteWhatsAppVoiceCommand,
    onRemoteChat: handleRemoteWhatsAppChat,
  });

  // Trigger news briefing automatically once articles arrive after a "Read news" voice command
  useEffect(() => {
    if (!pendingPlayNews || !news?.articles?.length) return;
    setPendingPlayNews(false);
    voice.startNewsBriefing(news.articles, 0);
  }, [news, pendingPlayNews, voice]);

  // Spacebar shortcut for push-to-talk when not typing or messaging
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || settingsOpen || mobileView === 'connect') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      voice.togglePrimaryMic();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileView, settingsOpen, voice]);

  const isBriefingActive =
    voice.briefing.status === 'loading' ||
    voice.briefing.status === 'playing' ||
    voice.briefing.status === 'paused';

  const counterText =
    uiLanguage === 'en'
      ? `${voice.briefing.currentIndex + 1}/${voice.briefing.items.length}`
      : formatBriefingCounterBn(voice.briefing.currentIndex, voice.briefing.items.length);

  const statusText =
    voice.isStandby && voice.voiceState === 'idle'
      ? voice.wakeWordListening
        ? copy.status.standbyListening
        : copy.status.standbyTapOnly
      : voice.briefing.status === 'paused'
        ? `${copy.status.briefingPaused} · ${counterText}`
        : voice.briefing.status === 'loading'
          ? `${copy.status.briefingLoading} · ${counterText}`
          : voice.briefing.status === 'playing'
            ? voice.isMuted
              ? `${copy.status.briefingMuted} · ${counterText}`
              : `${copy.status.briefingPlaying} · ${counterText}`
            : voice.voiceState === 'listening'
              ? voice.liveConnected
                ? copy.status.listeningLive
                : copy.status.listeningHybrid
              : voice.voiceState === 'connecting'
                ? copy.status.connectingLive
                : voice.voiceState === 'processing'
                  ? copy.status.processing
                  : voice.voiceState === 'speaking'
                    ? voice.liveConnected
                      ? copy.status.speakingLive
                      : copy.status.speakingHybrid
                    : voice.voiceState === 'error'
                      ? voice.error?.code === 'QUOTA_EXCEEDED'
                        ? copy.status.quotaError
                        : voice.error?.code === 'RATE_LIMITED'
                          ? copy.status.rateLimitError
                          : copy.status.genericError
                      : modeOptions.find((m) => m.id === mode)?.hint || '';

  const micLabel =
    voice.micPermission === 'granted'
      ? copy.status.micGranted
      : voice.micPermission === 'denied'
        ? copy.status.micDenied
        : voice.micPermission === 'unavailable'
          ? copy.status.micUnavailable
          : copy.status.micPrompt;

  const handleModeChange = (nextMode: AgentMode) => {
    setMode(nextMode);
    handleUpdatePreferences({ ...preferences, defaultMode: nextMode });
    if (nextMode === 'news') {
      setActiveTab('news');
      if (!news) void fetchNews(false);
    } else if (nextMode === 'banter') {
      setActiveTab('transcript');
    }
  };

  const handleChangePersonality = useCallback(
    (aiPersonality: AiPersonality) => {
      setPreferences((prev) => {
        const next: UserPreferences = { ...prev, aiPersonality };
        savePreferences(next);
        return next;
      });
    },
    []
  );

  const handleChangeMood = useCallback((currentMood: UserMood | null) => {
    setPreferences((prev) => {
      const next: UserPreferences = { ...prev, currentMood };
      savePreferences(next);
      return next;
    });
  }, []);

  const handleSelectSection = (section: AppSection) => {
    if (section === 'connect') setConnectMounted(true);
    setMobileView(section);
    if (section === 'news') {
      setActiveTab('news');
      if (!news) void fetchNews(false);
    } else if (section === 'transcript') {
      setActiveTab('transcript');
    } else if (section === 'web') {
      setActiveTab('web');
    }
  };

  const handleStartBriefing = useCallback(
    (articles: NonNullable<typeof news>['articles'], startIndex = 0) => {
      voice.startNewsBriefing(articles, startIndex);
    },
    [voice]
  );

  return (
    <MotionConfig reducedMotion="user">
      {showSplash && <OpeningSplash onComplete={handleSplashComplete} />}
      <div
        id="top"
        className="toki-canvas min-h-screen text-slate-100 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-10"
      >
        <Header
          uiLanguage={uiLanguage}
          onToggleLanguage={handleToggleLanguage}
          activeSection={mobileView}
          connectUnreadCount={connectUnreadCount}
          onSelectSection={handleSelectSection}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <MessageNotificationPopup
          notification={connectNotification}
          uiLanguage={uiLanguage}
          onOpenAndListen={handleOpenNotification}
          onDismiss={() => setConnectNotification(null)}
        />

        {/* Ready-to-send voice message banner (visible everywhere during two-step dictation) */}
        <AnimatePresence>
          {pendingMsgRecipient && (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="fixed inset-x-3 top-16 z-40 mx-auto max-w-md rounded-2xl border border-[#7C8CFF]/50 bg-[#0D111C]/95 px-4 py-3 shadow-[0_14px_38px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:top-20"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7C8CFF]/18 text-[#7C8CFF]">
                    <Mic className="h-4 w-4 animate-pulse" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#7C8CFF]">
                      {uiLanguage === 'en'
                        ? `Ready to message ${pendingMsgRecipient.displayName}`
                        : `${pendingMsgRecipient.displayName}-কে মেসেজ পাঠাতে প্রস্তুত`}
                    </p>
                    <p className="text-[11px] text-white/80">
                      {uiLanguage === 'en'
                        ? 'Speak your message now — say "Cancel" to stop'
                        : 'এখন তোমার মেসেজ বলো — বাতিল করতে "বাদ দাও" বলো'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearPendingRecipient}
                  className="shrink-0 rounded-lg border border-white/15 px-2.5 py-1 text-[11px] font-medium text-white/80 hover:text-white cursor-pointer"
                >
                  {uiLanguage === 'en' ? 'Cancel' : 'বাতিল'}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.main
          initial={{ scale: 0.97, opacity: 0.86 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.85, delay: 1.95, ease: [0.16, 1, 0.3, 1] }}
          className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:px-8 lg:pt-10"
        >
          {connectMounted && (
            <section
              className={mobileView === 'connect' ? 'space-y-4' : 'hidden'}
              aria-hidden={mobileView !== 'connect'}
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-medium tracking-[0.02em] text-[#7C8CFF]/90">
                    {copy.hero.connectEyebrow}
                  </p>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
                    {copy.hero.connectTitleStart}{' '}
                    <span className="text-[#7C8CFF]">{copy.hero.connectTitleAccent}</span>
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectSection('voice')}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-white/85 transition-colors hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] cursor-pointer"
                >
                  {copy.hero.backToAssistant}
                </button>
              </div>
              <Suspense
                fallback={
                  mobileView === 'connect' ? (
                    <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-white/[0.07] bg-[#0D111C]/80">
                      <Loader2 className="h-6 w-6 animate-spin text-[#7C8CFF]" aria-hidden="true" />
                    </div>
                  ) : null
                }
              >
                <VoiceConnectView
                  visible={mobileView === 'connect'}
                  uiLanguage={uiLanguage}
                  initialInviteCode={inviteCode}
                  defaultVoicePersona={preferences.voicePersona}
                  preferBrowserTts={preferences.preferBrowserTts}
                  isAssistantBusy={
                    isBriefingActive ||
                    voice.voiceState === 'listening' ||
                    voice.voiceState === 'speaking' ||
                    voice.voiceState === 'processing' ||
                    voice.voiceState === 'connecting'
                  }
                  isAssistantMuted={voice.isMuted}
                  isAssistantVolume={preferences.volume ?? 0.85}
                  openConversationRequest={openConvRequest}
                  requestedSubtab={connectSubtabReq}
                  onClearSubtabRequest={handleClearConnectSubtabReq}
                  onClearOpenRequest={handleClearOpenConvRequest}
                  onUnreadChange={setConnectUnreadCount}
                  onNotificationChange={setConnectNotification}
                  onBridgeChange={handleBridgeChange}
                  onVoiceSendToFriend={(friend) => void handleStartVoiceMessageTo(friend)}
                />
              </Suspense>
            </section>
          )}

          {mobileView === 'companion' && (
            <section className="space-y-4">
              <Suspense
                fallback={
                  <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-white/[0.07] bg-[#0D111C]/80">
                    <Loader2 className="h-6 w-6 animate-spin text-[#A78BFA]" aria-hidden="true" />
                  </div>
                }
              >
                <CompanionHub
                  uiLanguage={uiLanguage}
                  personality={preferences.aiPersonality ?? 'chill'}
                  mood={preferences.currentMood ?? null}
                  companionState={companionState}
                  onUpdateCompanionState={updateCompanionState}
                  onChangePersonality={handleChangePersonality}
                  onChangeMood={handleChangeMood}
                  onPlayPlaylist={(query) => {
                    void music.playQuery(query);
                  }}
                  onStartConversation={(starter) => {
                    updateCompanionState(touchDailyStreak);
                    handleSelectSection('transcript');
                    void voice.sendTextTurn(starter, 'text');
                  }}
                  onSpeakText={(text) => void voice.speakText(text, 'banter')}
                />
              </Suspense>
            </section>
          )}

          {mobileView === 'games' && (
            <section className="space-y-4">
              <Suspense
                fallback={
                  <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-white/[0.07] bg-[#0D111C]/80">
                    <Loader2 className="h-6 w-6 animate-spin text-[#F472B6]" aria-hidden="true" />
                  </div>
                }
              >
                <GamesHub
                  uiLanguage={uiLanguage}
                  companionState={companionState}
                  onUpdateCompanionState={updateCompanionState}
                />
              </Suspense>
            </section>
          )}

          {mobileView === 'rooms' && (
            <section className="space-y-4">
              <Suspense
                fallback={
                  <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-white/[0.07] bg-[#0D111C]/80">
                    <Loader2 className="h-6 w-6 animate-spin text-[#34D399]" aria-hidden="true" />
                  </div>
                }
              >
                <RoomsHub
                  uiLanguage={uiLanguage}
                  mood={preferences.currentMood ?? null}
                  voicePersona={preferences.voicePersona}
                  personality={preferences.aiPersonality ?? 'chill'}
                  volume={preferences.volume ?? 1.0}
                  isMuted={voice.isMuted}
                />
              </Suspense>
            </section>
          )}

          {mobileView === 'whatsapp' && (
            <section className="space-y-4">
              <Suspense
                fallback={
                  <div className="flex min-h-[360px] items-center justify-center rounded-3xl border border-white/[0.07] bg-[#0D111C]/80">
                    <Loader2 className="h-6 w-6 animate-spin text-[#25D366]" aria-hidden="true" />
                  </div>
                }
              >
                <WhatsAppHub
                  uiLanguage={uiLanguage}
                  signedIn={Boolean(whatsapp.user)}
                  authReady={whatsapp.authReady}
                  loading={whatsapp.loading}
                  bridgeConnected={whatsapp.bridgeConnected}
                  serverStatus={whatsapp.serverStatus}
                  linkedPhoneMasked={whatsapp.linkedPhoneMasked}
                  isLinked={whatsapp.isLinked}
                  permissions={whatsapp.permissions}
                  logs={whatsapp.logs}
                  pendingCode={whatsapp.pendingCode}
                  pendingCodeExpiresAt={whatsapp.pendingCodeExpiresAt}
                  waDeepLink={whatsapp.waDeepLink}
                  error={whatsapp.error}
                  onSignIn={whatsapp.signIn}
                  onRefreshStatus={whatsapp.refreshStatus}
                  onGenerateCode={whatsapp.generateCode}
                  onLinkPhone={whatsapp.linkPhoneManually}
                  onUnlink={whatsapp.unlinkPhone}
                  onUpdatePermissions={whatsapp.updatePermissions}
                  onSendCommand={whatsapp.sendCommand}
                  onClearLogs={whatsapp.clearLogs}
                  onBackToVoice={() => handleSelectSection('voice')}
                />
              </Suspense>
            </section>
          )}

          {mobileView !== 'connect' &&
            mobileView !== 'companion' &&
            mobileView !== 'games' &&
            mobileView !== 'rooms' &&
            mobileView !== 'whatsapp' && (
            <>
              {/* Hero Statement + Clean Mode Switcher & Messaging Action */}
              <section className="flex flex-col items-center justify-between gap-5 text-center lg:flex-row lg:items-end lg:text-left">
                <div>
                  <motion.h1
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                    className="font-display text-3xl font-bold tracking-tight text-white sm:text-5xl"
                    style={{ textWrap: 'balance' }}
                  >
                    {copy.hero.titleStart}{' '}
                    <span className="gemini-text">{copy.hero.titleAccent}</span>
                  </motion.h1>
                  <motion.p
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                    className="mt-2.5 max-w-xl text-sm sm:text-base text-[#9AA6BE]"
                  >
                    {copy.hero.subtitle}
                  </motion.p>
                </div>

                {/* Clean Mode Switcher (Messages lives cleanly in Header & Mobile Nav) */}
                <div className="flex items-center justify-center lg:justify-end">
                  <div
                    role="tablist"
                    aria-label="Conversation mode"
                    className="relative inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-white/[0.09] bg-[#0B0F1A]/85 p-1 shadow-lg backdrop-blur-xl"
                  >
                    {modeOptions.map((opt) => {
                      const active = mode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleModeChange(opt.id)}
                          className={`relative z-10 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'font-semibold text-white'
                              : 'text-[#9AA6BE] hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="toki-active-mode"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="gemini-surface-pill absolute inset-0 -z-10 rounded-xl shadow-[0_8px_22px_-8px_rgba(96,165,250,0.65)]"
                            />
                          )}
                          {opt.id === 'news' ? (
                            <Newspaper className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : opt.id === 'banter' ? (
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Main Responsive 2-Column Workspace */}
              <section className="mt-7 grid grid-cols-1 items-stretch gap-6 lg:mt-9 lg:grid-cols-12">
                {/* Voice Orb & Controls Stage */}
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                  className={`glass-panel flex-col items-center justify-between rounded-3xl p-6 sm:p-8 lg:col-span-6 lg:flex lg:min-h-[600px] ${
                    mobileView === 'voice' ? 'flex' : 'hidden'
                  }`}
                >
                  <div className="flex w-full items-center justify-between text-xs text-[#9AA6BE]">
                    <span className="inline-flex items-center gap-1.5">
                      {voice.micPermission === 'denied' || voice.micPermission === 'unavailable' ? (
                        <MicOff className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                      ) : (
                        <Mic className="h-3.5 w-3.5 text-[#7C8CFF]" aria-hidden="true" />
                      )}
                      <span>{micLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-2 text-[#9AA6BE]">
                      {voice.liveConnected && (
                        <span className="font-mono tabular-nums text-[#7C8CFF]">
                          {formatSessionTimer(voice.sessionSeconds)}
                        </span>
                      )}
                      <span>
                        {voice.activeEngine === 'gemini-live'
                          ? 'Gemini Live'
                          : voice.activeEngine === 'hybrid'
                            ? copy.status.hybridEngine
                            : voice.lastIntent === 'news'
                              ? copy.status.lastNews
                              : voice.lastIntent === 'banter'
                                ? copy.status.lastBanter
                                : copy.status.defaultLangBadge}
                      </span>
                    </span>
                  </div>

                  <div className="my-3 flex flex-col items-center w-full">
                    <VoiceOrb
                      state={voice.voiceState}
                      audioLevel={voice.audioLevel}
                      isMuted={voice.isMuted}
                      isStandby={voice.isStandby}
                      uiLanguage={uiLanguage}
                      onPress={voice.togglePrimaryMic}
                    />

                    <div className="mt-1 flex w-full justify-center">
                      <WaveformBar bins={voice.waveformBins} state={voice.voiceState} />
                    </div>

                    <AnimatePresence mode="wait">
                      <motion.p
                        key={statusText}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16 }}
                        aria-live="polite"
                        className={`mt-3 min-h-[24px] text-center text-sm font-medium ${
                          voice.voiceState === 'error'
                            ? 'text-rose-300'
                            : voice.isStandby && voice.voiceState === 'idle'
                              ? 'text-indigo-200/90'
                              : voice.voiceState === 'listening' || voice.voiceState === 'speaking'
                                ? 'text-[#7C8CFF]'
                                : 'text-[#9AA6BE]'
                        }`}
                      >
                        {statusText}
                      </motion.p>
                    </AnimatePresence>

                    <AnimatePresence>
                      {isBriefingActive && voice.briefing.currentHeadline ? (
                        <motion.div
                          key={voice.briefing.currentArticleId || 'active-brief'}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="mt-2.5 w-full max-w-md rounded-2xl border border-[#7C8CFF]/25 bg-[#7C8CFF]/[0.07] px-4 py-2.5 text-center"
                        >
                          <p className="text-sm font-medium leading-snug text-white">
                            {voice.briefing.currentHeadline}
                          </p>
                          {voice.briefing.currentSourceName && (
                            <p className="mt-1 text-[11px] text-[#9AA6BE]">
                              {copy.news.sourcePrefix} {voice.briefing.currentSourceName}
                            </p>
                          )}
                        </motion.div>
                      ) : (
                        voice.liveTranscript && (
                          <motion.p
                            initial={{ opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            className="mt-2.5 max-w-sm rounded-2xl border border-[#7C8CFF]/25 bg-[#7C8CFF]/[0.07] px-4 py-2 text-center text-sm text-white/95"
                          >
                            “{voice.liveTranscript}”
                          </motion.p>
                        )
                      )}
                    </AnimatePresence>
                  </div>

                  <div className="w-full space-y-4">
                    {voice.sessionNotice && !voice.error && (
                      <div
                        role="status"
                        className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs sm:text-sm text-white/85"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Info className="h-4 w-4 shrink-0 text-[#7C8CFF]" aria-hidden="true" />
                          <p className="leading-relaxed">{voice.sessionNotice}</p>
                        </div>
                        <button
                          type="button"
                          onClick={voice.clearNotice}
                          aria-label={copy.controls.dismissNotice}
                          className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl text-[#9AA6BE] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {voice.error && (
                      <ErrorBanner
                        error={voice.error}
                        onRetry={() => {
                          voice.clearError();
                          voice.togglePrimaryMic();
                        }}
                        secondaryAction={
                          voice.error.code === 'LIVE_DISCONNECTED' ||
                          voice.error.code === 'QUOTA_EXCEEDED' ||
                          voice.error.code === 'RATE_LIMITED'
                            ? {
                                label: copy.controls.hybridMode,
                                onClick: () => {
                                  voice.clearError();
                                  void voice.startHybridVoice();
                                },
                              }
                            : undefined
                        }
                        onDismiss={voice.clearError}
                      />
                    )}

                    {/* Simple 3-button primary control row */}
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => voice.setIsMuted((m) => !m)}
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          voice.isMuted
                            ? 'border-amber-400/45 bg-amber-500/12 text-amber-200'
                            : 'border-white/10 bg-white/[0.04] text-white/85 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        {voice.isMuted ? (
                          <VolumeX className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                        )}
                        {voice.isMuted ? copy.controls.unmute : copy.controls.mute}
                      </motion.button>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={
                          voice.isStandby
                            ? () => voice.wakeFromStandby()
                            : () => voice.enterStandby()
                        }
                        className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          voice.isStandby
                            ? 'border-indigo-400/45 bg-indigo-500/18 text-indigo-100 hover:bg-indigo-500/30'
                            : 'border-white/10 bg-white/[0.04] text-white/85 hover:border-indigo-400/40 hover:text-indigo-200'
                        }`}
                      >
                        <Moon className="h-4 w-4" aria-hidden="true" />
                        {voice.isStandby ? copy.controls.wake : copy.controls.standby}
                      </motion.button>

                      {isBriefingActive ? (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={
                            voice.briefing.status === 'paused'
                              ? voice.resumeNewsBriefing
                              : voice.pauseNewsBriefing
                          }
                          className="gemini-btn inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.02] whitespace-nowrap cursor-pointer"
                        >
                          {voice.briefing.status === 'paused' ? (
                            <>
                              <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                              {copy.controls.resume}
                            </>
                          ) : (
                            <>
                              <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                              {copy.controls.pause}
                            </>
                          )}
                        </motion.button>
                      ) : (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={voice.interruptPlayback}
                          disabled={voice.voiceState !== 'speaking'}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-white/85 transition-colors hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] disabled:opacity-40 whitespace-nowrap cursor-pointer"
                        >
                          <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          {copy.controls.stopAudio}
                        </motion.button>
                      )}

                      {voice.liveConnected && (
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={voice.stopAll}
                          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-2 text-sm font-medium text-rose-200 transition-colors hover:bg-rose-500/25 hover:text-white whitespace-nowrap cursor-pointer"
                        >
                          <PhoneOff className="h-4 w-4" aria-hidden="true" />
                          {copy.controls.endSession}
                        </motion.button>
                      )}
                    </div>

                    {/* Subtle inline voice tone selector + quick voice command hint */}
                    <div className="space-y-1.5 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-[#9AA6BE]">
                        <span>
                          {copy.controls.voiceLabel}:{' '}
                          <strong className="font-medium text-white/90">
                            {preferences.voicePersona}
                          </strong>
                        </span>
                        <span aria-hidden="true" className="text-white/20">·</span>
                        <button
                          type="button"
                          onClick={() => void voice.switchVoiceRandom()}
                          className="inline-flex items-center gap-1 text-[#7C8CFF] hover:text-[#A78BFA] cursor-pointer"
                        >
                          <Shuffle className="h-3 w-3" aria-hidden="true" />
                          {copy.controls.changeShort}
                        </button>
                        {voice.voiceHistoryCount > 0 && (
                          <>
                            <span aria-hidden="true" className="text-white/20">·</span>
                            <button
                              type="button"
                              onClick={() => void voice.switchVoicePrevious()}
                              className="inline-flex items-center gap-1 text-[#9AA6BE] hover:text-white cursor-pointer"
                            >
                              <Undo2 className="h-3 w-3" aria-hidden="true" />
                              {copy.controls.undoShort}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>

                {/* Right Panel: Fluid Tabbed Transcript & Bangladesh News */}
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                  className={`glass-panel flex-col overflow-hidden rounded-3xl lg:col-span-6 lg:flex lg:h-[600px] ${
                    mobileView === 'voice' ? 'hidden' : 'flex min-h-[500px]'
                  }`}
                >
                  <div className="relative grid grid-cols-3 border-b border-white/[0.07] bg-white/[0.015] p-1.5">
                    {(['transcript', 'news', 'web'] as const).map((tab) => {
                      const active = activeTab === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => {
                            setActiveTab(tab);
                            setMobileView(tab);
                            if (tab === 'news' && !news) void fetchNews(false);
                          }}
                          className={`relative z-10 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            active ? 'text-white' : 'text-[#9AA6BE] hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="toki-active-panel-tab"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="absolute inset-0 -z-10 rounded-xl border border-white/[0.08] bg-white/[0.08]"
                            />
                          )}
                          {tab === 'transcript' ? (
                            <MessageSquare className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                          ) : tab === 'news' ? (
                            <Newspaper className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                          ) : (
                            <Globe className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                          )}
                          {tab === 'transcript'
                            ? copy.nav.transcript
                            : tab === 'news'
                              ? copy.nav.news
                              : copy.nav.web}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative min-h-0 flex-1 overflow-hidden">
                    <AnimatePresence mode="wait" initial={false}>
                      {activeTab === 'transcript' ? (
                        <motion.div
                          key="tab-transcript"
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: 10 }}
                          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full"
                        >
                          <TranscriptPanel
                            uiLanguage={uiLanguage}
                            messages={voice.messages}
                            liveTranscript={voice.liveTranscript}
                            mode={mode}
                            busy={voice.voiceState === 'processing' || voice.voiceState === 'connecting'}
                            briefing={voice.briefing}
                            isMuted={voice.isMuted}
                            onPauseBriefing={voice.pauseNewsBriefing}
                            onResumeBriefing={voice.resumeNewsBriefing}
                            onStopBriefing={() => voice.stopNewsBriefing('stopped')}
                            onSendText={(text) => void voice.sendTextTurn(text, 'text')}
                            onSpeakReply={(text, intent) =>
                              void voice.speakText(text, intent === 'news' ? 'news' : 'banter')
                            }
                            onClear={voice.clearConversation}
                          />
                        </motion.div>
                      ) : activeTab === 'news' ? (
                        <motion.div
                          key="tab-news"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full"
                        >
                          <Suspense
                            fallback={
                              <div className="flex h-full min-h-[360px] items-center justify-center">
                                <Loader2 className="h-5 w-5 animate-spin text-[#7C8CFF]" aria-hidden="true" />
                              </div>
                            }
                          >
                            <NewsBriefPanel
                              uiLanguage={uiLanguage}
                              news={news}
                              loading={newsLoading}
                              error={newsError}
                              briefing={voice.briefing}
                              isMuted={voice.isMuted}
                              onRefresh={() => void fetchNews(true)}
                              onStartBriefing={handleStartBriefing}
                              onPauseBriefing={voice.pauseNewsBriefing}
                              onResumeBriefing={voice.resumeNewsBriefing}
                              onStopBriefing={() => voice.stopNewsBriefing('stopped')}
                              onNextBriefing={voice.nextNewsBriefingItem}
                            />
                          </Suspense>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="tab-web"
                          initial={{ opacity: 0, x: 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -10 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="h-full"
                        >
                          <Suspense
                            fallback={
                              <div className="flex h-full min-h-[360px] items-center justify-center">
                                <Loader2 className="h-5 w-5 animate-spin text-[#7C8CFF]" aria-hidden="true" />
                              </div>
                            }
                          >
                            <WebSearchPanel
                              uiLanguage={uiLanguage}
                              isSpeaking={voice.voiceState === 'speaking'}
                              externalSearch={externalSearch}
                              externalResult={voiceSearchResult}
                              externalLoading={voiceSearchLoading}
                              externalError={voiceSearchError}
                              onSpeakText={(text) => void voice.speakText(text, 'news')}
                              onStopAudio={voice.interruptPlayback}
                            />
                          </Suspense>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              </section>
            </>
          )}

          <footer className="mt-10 border-t border-white/[0.07] pt-6 pb-2 flex flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
            <div className="flex flex-col items-center gap-1.5 sm:flex-row sm:gap-3">
              <TokiLogo size="sm" surface="dark" />
              <span aria-hidden="true" className="hidden h-3.5 w-px bg-white/15 sm:inline-block" />
              <p className="text-xs text-[#9AA6BE]">{copy.footer.tagline}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#9AA6BE]">
              <span>{copy.footer.subTagline}</span>
              <span aria-hidden="true" className="text-white/20">·</span>
              <span>© 2026 TOKI AI by Zentry Studio</span>
            </div>
          </footer>
        </motion.main>

        {/* Compact Mobile Bottom Thumb Navigation */}
        <nav
          aria-label="Mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-white/[0.08] bg-[#06070B]/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        >
          <div className="mx-auto grid h-14 max-w-lg grid-cols-5">
            {[
              { id: 'voice' as const, label: copy.nav.voiceMobile, Icon: Mic },
              { id: 'companion' as const, label: uiLanguage === 'bn' ? 'হাব' : 'Hub', Icon: Sparkles },
              { id: 'games' as const, label: uiLanguage === 'bn' ? 'গেমস' : 'Play', Icon: Gamepad2 },
              { id: 'rooms' as const, label: uiLanguage === 'bn' ? 'রুমস' : 'Rooms', Icon: Radio },
              { id: 'connect' as const, label: copy.nav.messages, Icon: MessageCircle },
            ].map(({ id, label, Icon }) => {
              const active = mobileView === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectSection(id)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    active ? 'text-[#7C8CFF]' : 'text-[#9AA6BE] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="toki-mobile-nav-indicator"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className="absolute inset-x-6 top-0 h-0.5 rounded-full bg-[#7C8CFF]"
                    />
                  )}
                  <span className="relative">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    {id === 'connect' && connectUnreadCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-[#7C8CFF]"
                      />
                    )}
                  </span>
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {settingsOpen && (
          <Suspense fallback={null}>
            <SettingsDrawer
              open={settingsOpen}
              onClose={() => setSettingsOpen(false)}
              preferences={preferences}
              onUpdate={handleUpdatePreferences}
              feeds={
                health?.feeds ?? [
                  { id: 'bbc-bangla', name: 'BBC Bangla', language: 'bn', siteUrl: 'https://www.bbc.com/bengali' },
                  { id: 'prothom-alo', name: 'Prothom Alo', language: 'bn', siteUrl: 'https://www.prothomalo.com' },
                  { id: 'daily-star', name: 'The Daily Star', language: 'en', siteUrl: 'https://www.thedailystar.net' },
                  { id: 'jagonews24', name: 'Jago News 24', language: 'bn', siteUrl: 'https://www.jagonews24.com' },
                  { id: 'dw-bangla', name: 'DW Bangla', language: 'bn', siteUrl: 'https://www.dw.com/bn' },
                ]
              }
              health={health}
              whatsappLinked={whatsapp.isLinked}
              onOpenWhatsApp={() => {
                setSettingsOpen(false);
                handleSelectSection('whatsapp');
              }}
            />
          </Suspense>
        )}
        <AnimatePresence>
          {volumeToast && (
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.95 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-none fixed left-1/2 top-20 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#7C8CFF]/40 bg-[#0D111C]/95 px-4 py-2 text-xs font-semibold text-[#F8FAFC] shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-xl"
              role="status"
              aria-live="polite"
            >
              {volumeToast.muted ? (
                <VolumeX className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#7C8CFF]" aria-hidden="true" />
              )}
              <span>
                {volumeToast.muted
                  ? uiLanguage === 'en'
                    ? 'Muted'
                    : 'মিউট'
                  : `${uiLanguage === 'en' ? 'Volume' : 'ভলিউম'} ${volumeToast.pct}%`}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <MusicPlayerBar
          visible={music.isVisible}
          track={music.currentTrack}
          isPlaying={music.isPlaying}
          isLoading={music.isLoading}
          currentTime={music.currentTime}
          duration={music.duration}
          error={music.error}
          volume={preferences.volume ?? 1.0}
          isMuted={voice.isMuted}
          uiLanguage={uiLanguage}
          onTogglePlayPause={music.togglePlayPause}
          onPrevious={() => void music.previous()}
          onNext={() => void music.next()}
          onSeek={music.seek}
          onVolumeChange={(v) => applyVolumeLevel(v)}
          onToggleMute={() => voice.setIsMuted((prev) => !prev)}
          onClose={music.stop}
        />
      </div>
    </MotionConfig>
  );
}
