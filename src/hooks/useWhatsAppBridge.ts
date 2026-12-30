import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, type User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  appendWhatsAppLog,
  DEFAULT_WHATSAPP_PERMISSIONS,
  deleteWhatsAppLogs,
  fetchWhatsAppStatus,
  loadWhatsAppConfig,
  loadWhatsAppLogs,
  requestWhatsAppLinkCode,
  saveWhatsAppConfig,
  sendWhatsAppTestCommand,
  syncLinkedPhoneToServer,
  syncPermissionsToServer,
  unlinkWhatsAppOnServer,
  type WhatsAppLogRecord,
  type WhatsAppPermissionsState,
  type WhatsAppServerStatus,
} from '../lib/whatsappService';
import type { AgentMode, AiPersonality, UserMood } from '../types/toki';
import type { VoiceCommand } from '../utils/voiceCommands';

export interface DeviceStatusPayload {
  isPlaying: boolean;
  trackTitle: string | null;
  trackArtist: string | null;
  volume: number;
  isMuted: boolean;
  isStandby: boolean;
  mode: AgentMode;
  uiLanguage: 'en' | 'bn';
  personality: AiPersonality;
  mood: UserMood | null;
}

interface UseWhatsAppBridgeOptions {
  deviceStatus: DeviceStatusPayload;
  onRemoteWake: () => void;
  onRemoteVoiceCommand: (cmd: VoiceCommand, rawText: string) => void;
  onRemoteChat: (payload: { text: string; reply: string; speak: boolean; source: 'whatsapp' | 'tester' }) => void;
}

export function useWhatsAppBridge({
  deviceStatus,
  onRemoteWake,
  onRemoteVoiceCommand,
  onRemoteChat,
}: UseWhatsAppBridgeOptions) {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [serverStatus, setServerStatus] = useState<WhatsAppServerStatus | null>(null);
  const [linkedPhone, setLinkedPhone] = useState('');
  const [linkedPhoneMasked, setLinkedPhoneMasked] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<WhatsAppPermissionsState>(DEFAULT_WHATSAPP_PERMISSIONS);
  const [logs, setLogs] = useState<WhatsAppLogRecord[]>([]);
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [pendingCodeExpiresAt, setPendingCodeExpiresAt] = useState<number | null>(null);
  const [waDeepLink, setWaDeepLink] = useState<string | null>(null);
  const [hasConfigDoc, setHasConfigDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const statusRef = useRef(deviceStatus);
  const permsRef = useRef(permissions);
  const savedPhoneRef = useRef(linkedPhone);
  const hasConfigRef = useRef(hasConfigDoc);
  const onWakeRef = useRef(onRemoteWake);
  const onCmdRef = useRef(onRemoteVoiceCommand);
  const onChatRef = useRef(onRemoteChat);
  const statusPushTimerRef = useRef<number | null>(null);

  useEffect(() => {
    statusRef.current = deviceStatus;
  }, [deviceStatus]);
  useEffect(() => {
    permsRef.current = permissions;
  }, [permissions]);
  useEffect(() => {
    savedPhoneRef.current = linkedPhone;
  }, [linkedPhone]);
  useEffect(() => {
    hasConfigRef.current = hasConfigDoc;
  }, [hasConfigDoc]);
  useEffect(() => {
    onWakeRef.current = onRemoteWake;
  }, [onRemoteWake]);
  useEffect(() => {
    onCmdRef.current = onRemoteVoiceCommand;
  }, [onRemoteVoiceCommand]);
  useEffect(() => {
    onChatRef.current = onRemoteChat;
  }, [onRemoteChat]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const refreshStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const st = await fetchWhatsAppStatus();
      setServerStatus(st);
      if (st.linkedPhoneMasked) setLinkedPhoneMasked(st.linkedPhoneMasked);
      if (st.pendingCode && st.pendingCodeExpiresAt) {
        setPendingCode(st.pendingCode);
        setPendingCodeExpiresAt(st.pendingCodeExpiresAt);
      }
    } catch {
      // Non-fatal; UI still shows local/Firestore state
    }
  }, []);

  // Load persisted Firestore link config & command history once signed in
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setHasConfigDoc(false);
      setLinkedPhone('');
      setLinkedPhoneMasked(null);
      setPermissions(DEFAULT_WHATSAPP_PERMISSIONS);
      setLogs([]);
      setServerStatus(null);
      setPendingCode(null);
      setPendingCodeExpiresAt(null);
      setWaDeepLink(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const [cfg, recentLogs, st] = await Promise.all([
          loadWhatsAppConfig(user.uid).catch(() => null),
          loadWhatsAppLogs(user.uid).catch(() => []),
          fetchWhatsAppStatus().catch(() => null),
        ]);
        if (!active) return;
        if (cfg) {
          setHasConfigDoc(true);
          setLinkedPhone(cfg.linkedPhone);
          setLinkedPhoneMasked(cfg.linkedPhoneMasked || null);
          setPermissions({
            allowMusicControl: cfg.allowMusicControl,
            allowAiChat: cfg.allowAiChat,
            allowSystemControl: cfg.allowSystemControl,
            speakReplies: cfg.speakReplies,
          });
        }
        setLogs(recentLogs);
        if (st) {
          setServerStatus(st);
          if (!cfg?.linkedPhoneMasked && st.linkedPhoneMasked) {
            setLinkedPhoneMasked(st.linkedPhoneMasked);
          }
          if (st.pendingCode && st.pendingCodeExpiresAt) {
            setPendingCode(st.pendingCode);
            setPendingCodeExpiresAt(st.pendingCodeExpiresAt);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, user]);

  // Persistent real-time /ws/whatsapp socket authenticated with Firebase ID token
  useEffect(() => {
    if (!authReady || !user) {
      setBridgeConnected(false);
      return;
    }

    let disposed = false;

    const connect = async () => {
      if (disposed || !auth.currentUser) return;
      let idToken: string;
      try {
        idToken = await auth.currentUser.getIdToken();
      } catch {
        return;
      }
      if (disposed) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/whatsapp`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        ws.send(
          JSON.stringify({
            type: 'auth',
            idToken,
            savedPhone: savedPhoneRef.current || undefined,
            permissions: permsRef.current,
            status: statusRef.current,
          })
        );
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type?: string;
            isLinked?: boolean;
            linkedPhoneMasked?: string | null;
            phoneMasked?: string;
            phoneDigits?: string;
            logId?: string;
            source?: 'whatsapp' | 'tester';
            commandType?: string;
            command?: VoiceCommand;
            text?: string;
            reply?: string;
            speak?: boolean;
          };

          if (msg.type === 'ready') {
            setBridgeConnected(true);
            if (msg.linkedPhoneMasked) setLinkedPhoneMasked(msg.linkedPhoneMasked);
          } else if (msg.type === 'whatsappLinked') {
            setPendingCode(null);
            setPendingCodeExpiresAt(null);
            if (msg.phoneMasked) setLinkedPhoneMasked(msg.phoneMasked);
            if (msg.phoneDigits) {
              setLinkedPhone(msg.phoneDigits);
              if (auth.currentUser) {
                void saveWhatsAppConfig(auth.currentUser.uid, {
                  linkedPhone: msg.phoneDigits,
                  permissions: permsRef.current,
                  hasExisting: hasConfigRef.current,
                })
                  .then(() => setHasConfigDoc(true))
                  .catch(() => {});
              }
            }
          } else if (msg.type === 'whatsappUnlinked') {
            setLinkedPhone('');
            setLinkedPhoneMasked(null);
            if (auth.currentUser && hasConfigRef.current) {
              void saveWhatsAppConfig(auth.currentUser.uid, {
                linkedPhone: '',
                permissions: permsRef.current,
                hasExisting: true,
              }).catch(() => {});
            }
          } else if (msg.type === 'whatsappCommand') {
            const logEntry = {
              logId: msg.logId || `wa-${Date.now()}`,
              commandType: msg.commandType || 'command',
              text: msg.text || '',
              reply: msg.reply || '',
              source: msg.source === 'whatsapp' ? ('whatsapp' as const) : ('tester' as const),
            };
            if (msg.commandType === 'wake') {
              onWakeRef.current();
            } else if (msg.command) {
              onCmdRef.current(msg.command, logEntry.text);
            }
            if (auth.currentUser) {
              const uid = auth.currentUser.uid;
              setLogs((prev) => [
                { ...logEntry, uid, createdAt: null },
                ...prev.filter((l) => l.logId !== logEntry.logId),
              ].slice(0, 30));
              void appendWhatsAppLog(uid, logEntry).catch(() => {});
            }
          } else if (msg.type === 'whatsappChat') {
            const logEntry = {
              logId: msg.logId || `wa-${Date.now()}`,
              commandType: 'chat',
              text: msg.text || '',
              reply: msg.reply || '',
              source: msg.source === 'whatsapp' ? ('whatsapp' as const) : ('tester' as const),
            };
            onChatRef.current({
              text: logEntry.text,
              reply: logEntry.reply,
              speak: Boolean(msg.speak),
              source: logEntry.source,
            });
            if (auth.currentUser) {
              const uid = auth.currentUser.uid;
              setLogs((prev) => [
                { ...logEntry, uid, createdAt: null },
                ...prev.filter((l) => l.logId !== logEntry.logId),
              ].slice(0, 30));
              void appendWhatsAppLog(uid, logEntry).catch(() => {});
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        wsRef.current = null;
        setBridgeConnected(false);
        if (!disposed) {
          reconnectTimerRef.current = window.setTimeout(() => {
            reconnectTimerRef.current = null;
            void connect();
          }, 3000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    void connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      setBridgeConnected(false);
    };
  }, [authReady, user]);

  // Debounced device status updates to keep WhatsApp "status" answers accurate without flooding
  useEffect(() => {
    if (!bridgeConnected || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    if (statusPushTimerRef.current !== null) {
      window.clearTimeout(statusPushTimerRef.current);
    }
    statusPushTimerRef.current = window.setTimeout(() => {
      statusPushTimerRef.current = null;
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ type: 'deviceStatus', status: statusRef.current }));
        } catch {
          // Ignore transient send errors
        }
      }
    }, 350);
    return () => {
      if (statusPushTimerRef.current !== null) {
        window.clearTimeout(statusPushTimerRef.current);
        statusPushTimerRef.current = null;
      }
    };
  }, [
    bridgeConnected,
    deviceStatus.isPlaying,
    deviceStatus.trackTitle,
    deviceStatus.trackArtist,
    deviceStatus.volume,
    deviceStatus.isMuted,
    deviceStatus.isStandby,
    deviceStatus.mode,
    deviceStatus.uiLanguage,
    deviceStatus.personality,
    deviceStatus.mood,
  ]);

  const signIn = useCallback(async () => {
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  }, []);

  const generateCode = useCallback(async () => {
    setError(null);
    try {
      const res = await requestWhatsAppLinkCode();
      setPendingCode(res.code);
      setPendingCodeExpiresAt(res.expiresAt);
      setWaDeepLink(res.waDeepLink);
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not generate link code.';
      setError(msg);
      throw err;
    }
  }, []);

  const linkPhoneManually = useCallback(
    async (phoneNumber: string) => {
      if (!user) return;
      setError(null);
      try {
        const res = await syncLinkedPhoneToServer(phoneNumber);
        setLinkedPhone(phoneNumber.replace(/\D+/g, ''));
        setLinkedPhoneMasked(res.linkedPhoneMasked);
        await saveWhatsAppConfig(user.uid, {
          linkedPhone: phoneNumber,
          permissions: permsRef.current,
          hasExisting: hasConfigRef.current,
        });
        setHasConfigDoc(true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not link WhatsApp number.';
        setError(msg);
        throw err;
      }
    },
    [user]
  );

  const unlinkPhone = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      await unlinkWhatsAppOnServer();
      setLinkedPhone('');
      setLinkedPhoneMasked(null);
      setPendingCode(null);
      setPendingCodeExpiresAt(null);
      setWaDeepLink(null);
      if (hasConfigRef.current) {
        await saveWhatsAppConfig(user.uid, {
          linkedPhone: '',
          permissions: permsRef.current,
          hasExisting: true,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not disconnect WhatsApp.';
      setError(msg);
      throw err;
    }
  }, [user]);

  const updatePermissions = useCallback(
    async (next: WhatsAppPermissionsState) => {
      setPermissions(next);
      if (!user) return;
      setError(null);
      try {
        await Promise.all([
          syncPermissionsToServer(next),
          saveWhatsAppConfig(user.uid, {
            linkedPhone: savedPhoneRef.current,
            permissions: next,
            hasExisting: hasConfigRef.current,
          }),
        ]);
        setHasConfigDoc(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save permissions.');
      }
    },
    [user]
  );

  const sendCommand = useCallback(async (text: string) => {
    setError(null);
    try {
      return await sendWhatsAppTestCommand(text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Command failed.';
      setError(msg);
      throw err;
    }
  }, []);

  const clearLogs = useCallback(async () => {
    if (!user || logs.length === 0) return;
    setError(null);
    const ids = logs.map((l) => l.logId);
    setLogs([]);
    try {
      await deleteWhatsAppLogs(user.uid, ids);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear history.');
    }
  }, [logs, user]);

  return {
    user,
    authReady,
    loading,
    bridgeConnected,
    serverStatus,
    linkedPhoneMasked,
    isLinked: Boolean(linkedPhoneMasked),
    permissions,
    logs,
    pendingCode,
    pendingCodeExpiresAt,
    waDeepLink,
    error,
    signIn,
    refreshStatus,
    generateCode,
    linkPhoneManually,
    unlinkPhone,
    updatePermissions,
    sendCommand,
    clearLogs,
  };
}
