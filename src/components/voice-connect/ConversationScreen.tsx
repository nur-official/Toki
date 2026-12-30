import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldBan,
  Square,
  UserMinus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useTokiMessageReader } from '../../hooks/useTokiMessageReader';
import { OperationType, db, handleFirestoreError } from '../../lib/firebase';
import {
  blobToBase64,
  markConversationRead,
  markMessageStatusRead,
  removeOrBlockFriend,
  sendVoiceConnectMessage,
  updatePrivatePreferences,
} from '../../lib/voiceConnectService';
import type { VoicePersona } from '../../types/toki';
import type { UiLanguage } from '../../utils/i18n';
import { formatSpokenIncomingMessage } from '../../utils/voiceCommands';
import type {
  Conversation,
  Friendship,
  UserPrivateInfo,
  UserPublicProfile,
  VoiceConnectMessage,
} from '../../types/voiceConnect';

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

interface ConversationScreenProps {
  me: UserPublicProfile;
  privateInfo: UserPrivateInfo | null;
  receiverVoicePersona: VoicePersona;
  receiverPreferBrowserTts: boolean;
  isAssistantBusy: boolean;
  isAssistantMuted: boolean;
  isAssistantVolume?: number;
  friendship: Friendship;
  conversation: Conversation;
  friendPresence: 'online' | 'offline';
  uiLanguage: UiLanguage;
  speakLatestTrigger?: string | null;
  onBack: () => void;
}

function formatClock(ts?: { toDate?: () => Date } | null): string {
  if (!ts?.toDate) return '';
  try {
    return ts.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function ConversationScreen({
  me,
  privateInfo,
  receiverVoicePersona,
  receiverPreferBrowserTts,
  isAssistantBusy,
  isAssistantMuted,
  isAssistantVolume = 1,
  friendship,
  conversation,
  friendPresence,
  uiLanguage,
  speakLatestTrigger,
  onBack,
}: ConversationScreenProps) {
  const isUserA = conversation.participantA === me.uid;
  const friendUid = isUserA ? conversation.participantB : conversation.participantA;
  const friendName = isUserA ? conversation.participantBName : conversation.participantAName;
  const friendTokiId = isUserA ? friendship.userBTokiId : friendship.userATokiId;
  const friendPhotoUrl = isUserA
    ? conversation.participantBPhotoUrl
    : conversation.participantAPhotoUrl;

  const [messages, setMessages] = useState<VoiceConnectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const draftBaseRef = useRef('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const initialLoadedRef = useRef(false);
  const autoReadHandledIdsRef = useRef<Set<string>>(new Set());
  const handledSpeakTriggerRef = useRef<string | null>(null);
  const isEn = uiLanguage === 'en';

  const playbackSpeed = privateInfo?.playbackSpeed ?? 1.0;
  const autoReadEnabled = Boolean(privateInfo?.autoPlayVoice);

  const reader = useTokiMessageReader({
    voicePersona: receiverVoicePersona,
    playbackSpeed,
    preferBrowserTts: receiverPreferBrowserTts,
    isMuted: isAssistantMuted,
    volume: isAssistantVolume,
    isAssistantBusy: Boolean(speakLatestTrigger) ? false : isAssistantBusy,
  });

  const stopDictation = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop race
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setDictating(false);
  }, []);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore abort errors
        }
        recognitionRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    };
  }, []);

  // Reset auto-read tracking when switching conversations
  useEffect(() => {
    initialLoadedRef.current = false;
    autoReadHandledIdsRef.current.clear();
    reader.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.conversationId]);

  useEffect(() => {
    const convId = conversation.conversationId;
    const unsub = onSnapshot(
      query(
        collection(db, 'conversations', convId, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(100)
      ),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as VoiceConnectMessage);
        setMessages(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `conversations/${convId}/messages`);
      }
    );

    void markConversationRead(conversation, me.uid);
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.conversationId, me.uid]);

  // Handle auto-read strictly when receiver opted in, using receiver's own Toki AI voice
  useEffect(() => {
    if (messages.length === 0) return;

    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });

    const unreadIncoming: VoiceConnectMessage[] = [];
    for (const m of messages) {
      if (m.receiverId === me.uid && m.status !== 'read') {
        if (!autoReadHandledIdsRef.current.has(m.messageId)) {
          unreadIncoming.push(m);
        }
        void markMessageStatusRead(conversation.conversationId, m.messageId);
      }
    }

    if (!initialLoadedRef.current) {
      initialLoadedRef.current = true;
      // Mark already-read historical messages as seen so opening a thread never replays old history
      for (const m of messages) {
        if (m.status === 'read' || m.senderId === me.uid) {
          autoReadHandledIdsRef.current.add(m.messageId);
        }
      }
    }

    if (unreadIncoming.length > 0) {
      for (const m of unreadIncoming) {
        autoReadHandledIdsRef.current.add(m.messageId);
      }
      if (autoReadEnabled && !speakLatestTrigger) {
        reader.enqueueAutoRead(
          unreadIncoming.map((m) => ({
            messageId: m.messageId,
            text: formatSpokenIncomingMessage(m.senderName || friendName, m.text, uiLanguage),
          }))
        );
      }
    }

    // When opened directly by tapping a notification popup, immediately tell the user:
    // "[FriendName] tells you that [message]"
    if (speakLatestTrigger && handledSpeakTriggerRef.current !== speakLatestTrigger) {
      const latestIncoming = [...messages]
        .reverse()
        .find((m) => m.senderId === friendUid && m.text.trim().length > 0);
      if (latestIncoming) {
        handledSpeakTriggerRef.current = speakLatestTrigger;
        autoReadHandledIdsRef.current.add(latestIncoming.messageId);
        reader.replayMessage({
          messageId: latestIncoming.messageId,
          text: formatSpokenIncomingMessage(
            latestIncoming.senderName || friendName,
            latestIncoming.text,
            uiLanguage
          ),
        });
      }
    }

    void markConversationRead(conversation, me.uid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, autoReadEnabled, conversation.conversationId, me.uid, speakLatestTrigger, uiLanguage]);

  const handleToggleAutoRead = async () => {
    try {
      await updatePrivatePreferences(me.uid, { autoPlayVoice: !autoReadEnabled });
    } catch {
      setErrorMsg('Could not update auto-read preference.');
    }
  };

  const startDictation = async () => {
    setErrorMsg(null);
    if (isAssistantBusy) {
      setErrorMsg('Your Toki AI assistant is currently active. Stop it before dictating a reply.');
      return;
    }
    draftBaseRef.current = draft.trim() ? `${draft.trim()} ` : '';

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (RecognitionCtor) {
      try {
        const rec = new RecognitionCtor();
        rec.lang = 'bn-BD';
        rec.interimResults = true;
        rec.continuous = false;

        rec.onresult = (event) => {
          let spoken = '';
          for (let i = 0; i < event.results.length; i += 1) {
            spoken += event.results[i][0].transcript;
          }
          setDraft(`${draftBaseRef.current}${spoken.trim()}`.slice(0, 1200));
        };
        rec.onerror = (event) => {
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setErrorMsg('Microphone permission denied. Allow mic access to dictate your reply.');
          }
          setDictating(false);
          recognitionRef.current = null;
        };
        rec.onend = () => {
          setDictating(false);
          recognitionRef.current = null;
        };

        recognitionRef.current = rec;
        rec.start();
        setDictating(true);
        return;
      } catch {
        recognitionRef.current = null;
      }
    }

    // Fallback: record locally only to transcribe via existing /api/transcribe (never sends audio!)
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg('Microphone input is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        setDictating(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        setTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            transcript?: string;
            message?: string;
          };
          if (!res.ok) {
            throw new Error(data.message || 'Could not transcribe speech.');
          }
          if (data.transcript?.trim()) {
            setDraft(`${draftBaseRef.current}${data.transcript.trim()}`.slice(0, 1200));
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Transcription failed.');
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setDictating(true);
    } catch {
      setErrorMsg('Microphone permission denied. Allow mic access to dictate your reply.');
    }
  };

  const handleSendText = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    if (dictating) stopDictation();
    setSending(true);
    setErrorMsg(null);
    try {
      await sendVoiceConnectMessage({
        conversation,
        sender: me,
        receiverUid: friendUid,
        text,
      });
      setDraft('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleRemoveOrBlock = async (block: boolean) => {
    setMenuOpen(false);
    reader.stop();
    try {
      await removeOrBlockFriend({
        meUid: me.uid,
        friendUid,
        friendName,
        friendTokiId,
        friendship,
        block,
      });
      onBack();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update connection.');
    }
  };

  return (
    <div className="flex h-[560px] sm:h-[600px] flex-col rounded-2xl border border-white/[0.08] bg-[#0D0F14]/80 overflow-hidden">
      {/* Friend Header + Auto-Read Toggle */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-3 sm:px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              reader.stop();
              onBack();
            }}
            aria-label="Back to friends"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#9AA6BE] hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="relative h-9 w-9 shrink-0 rounded-full bg-[#161E33] flex items-center justify-center overflow-hidden border border-white/10">
            {friendPhotoUrl ? (
              <img
                src={friendPhotoUrl}
                alt={friendName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-xs font-bold text-[#7C8CFF]">
                {friendName.slice(0, 1).toUpperCase()}
              </span>
            )}
            <span
              className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#0D0F14] ${
                friendPresence === 'online' ? 'bg-[#7C8CFF]' : 'bg-[#64748B]'
              }`}
              aria-hidden="true"
            />
          </div>

          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{friendName}</p>
            <p className="truncate text-[11px] text-[#9AA6BE]">
              {friendPresence === 'online'
                ? isEn
                  ? 'Online'
                  : 'অনলাইন'
                : isEn
                  ? 'Offline'
                  : 'অফলাইন'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleToggleAutoRead()}
            title="Automatically read new received messages with your own Toki AI voice"
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
              autoReadEnabled
                ? 'border-[#7C8CFF]/50 bg-[#7C8CFF]/12 text-[#7C8CFF]'
                : 'border-white/10 text-[#9AA6BE] hover:border-white/25 hover:text-white'
            }`}
          >
            {autoReadEnabled ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">Auto-read</span>
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="inline-flex min-h-[36px] items-center rounded-xl border border-white/10 px-2.5 text-xs text-[#9AA6BE] hover:border-white/25 hover:text-white cursor-pointer"
          >
            Options
          </button>
        </div>

        {menuOpen && (
          <div className="absolute right-4 top-14 z-20 w-44 rounded-xl border border-white/12 bg-[#14171F] p-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => void handleRemoveOrBlock(false)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-white/90 hover:bg-white/[0.08] cursor-pointer"
            >
              <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
              Remove Friend
            </button>
            <button
              type="button"
              onClick={() => void handleRemoveOrBlock(true)}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/15 cursor-pointer"
            >
              <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
              Block User
            </button>
          </div>
        )}
      </div>

      {/* Message Stream */}
      <div className="toki-scrollbar flex-1 space-y-3.5 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#9AA6BE]">
            <Volume2 className="h-7 w-7 text-[#7C8CFF]/75" aria-hidden="true" />
            <p className="mt-2.5 text-sm font-medium text-white">
              {isEn ? `Start chatting with ${friendName}` : `${friendName}-এর সাথে চ্যাট শুরু করো`}
            </p>
            <p className="mt-1 max-w-xs leading-relaxed">
              {isEn
                ? 'Type or tap the mic below. When they open it, Toki reads your message aloud.'
                : 'নিচে লেখো বা মাইকে বলো। বন্ধু খুললেই Toki মুখে পড়ে শোনাবে।'}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const mine = msg.senderId === me.uid;
            const isActive = reader.activeMessageId === msg.messageId;
            const isPlaying = isActive && reader.status === 'playing';
            const isPaused = isActive && reader.status === 'paused';
            const isLoading = isActive && reader.status === 'loading';
            const hasReadableText = msg.text.trim().length > 0;

            return (
              <div
                key={msg.messageId}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                {/* Sender name displayed strictly as message metadata */}
                {!mine && (
                  <span className="mb-1 px-1 text-[11px] font-medium text-[#9AA6BE]">
                    {msg.senderName || friendName}
                  </span>
                )}

                <div
                  className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm ${
                    mine
                      ? 'border border-[#7C8CFF]/30 bg-[#7C8CFF]/[0.11] text-white'
                      : 'border border-white/[0.08] bg-white/[0.05] text-white/95'
                  }`}
                >
                  {hasReadableText ? (
                    <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>
                  ) : (
                    <p className="text-xs italic text-[#9AA6BE]">
                      Legacy audio-only message (sender audio playback is disabled).
                    </p>
                  )}

                  {hasReadableText && (
                    <div className="mt-2 flex items-center gap-2 border-t border-white/[0.08] pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          reader.toggleMessage({
                            messageId: msg.messageId,
                            text: mine
                              ? msg.text
                              : formatSpokenIncomingMessage(
                                  msg.senderName || friendName,
                                  msg.text,
                                  uiLanguage
                                ),
                          })
                        }
                        aria-label={isPlaying ? 'Pause reading' : isPaused ? 'Resume reading' : 'Listen'}
                        className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#7C8CFF]/15 px-2.5 text-[11px] font-medium text-[#7C8CFF] transition-colors hover:bg-[#7C8CFF] hover:text-[#FFFFFF] cursor-pointer"
                      >
                        {isLoading ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : isPlaying ? (
                          <Pause className="h-3 w-3 fill-current" aria-hidden="true" />
                        ) : (
                          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        )}
                        <span>
                          {isPlaying
                            ? isEn
                              ? 'Pause'
                              : 'বিরতি'
                            : isPaused
                              ? isEn
                                ? 'Resume'
                                : 'চালু'
                              : isEn
                                ? 'Listen'
                                : 'শোনো'}
                        </span>
                      </button>

                      {isActive && (isPlaying || isPaused) && (
                        <button
                          type="button"
                          onClick={() =>
                            reader.replayMessage({
                              messageId: msg.messageId,
                              text: mine
                                ? msg.text
                                : formatSpokenIncomingMessage(
                                    msg.senderName || friendName,
                                    msg.text,
                                    uiLanguage
                                  ),
                            })
                          }
                          aria-label="Replay"
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-white/75 hover:border-[#7C8CFF]/50 hover:text-[#7C8CFF] cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}

                      {isActive && reader.progress > 0 && (
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
                          <div
                            className="h-full rounded-full bg-[#7C8CFF] transition-all"
                            style={{ width: `${reader.progress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#9AA6BE] tabular-nums">
                  <span>{formatClock(msg.createdAt)}</span>
                  {mine &&
                    (msg.status === 'read' ? (
                      <CheckCheck className="h-3.5 w-3.5 text-[#7C8CFF]" aria-label="Read" />
                    ) : (
                      <Check className="h-3.5 w-3.5" aria-label="Sent" />
                    ))}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Notices */}
      {(errorMsg || reader.notice) && (
        <div className="px-4 pb-2">
          <div
            className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
              errorMsg
                ? 'border border-rose-500/35 bg-rose-950/35 text-rose-100'
                : 'border border-amber-400/30 bg-amber-500/10 text-amber-100'
            }`}
          >
            <span>{errorMsg || reader.notice}</span>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                reader.clearNotice();
              }}
              className="shrink-0 text-[11px] underline opacity-80 hover:opacity-100 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Composer: Text or Microphone Dictation (transcribed to text — no sender audio sent) */}
      <form
        onSubmit={(e) => void handleSendText(e)}
        className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] bg-black/25 p-3"
      >
        <button
          type="button"
          onClick={() => (dictating ? stopDictation() : void startDictation())}
          disabled={sending || transcribing}
          aria-label={dictating ? 'Stop dictating reply' : 'Dictate reply with microphone'}
          title="Dictate your reply into text (never sends your recorded voice)"
          className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors cursor-pointer ${
            dictating
              ? 'bg-rose-500 text-white'
              : 'border border-white/12 bg-white/[0.05] text-[#7C8CFF] hover:border-[#7C8CFF]/50'
          }`}
        >
          {transcribing ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : dictating ? (
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            dictating
              ? 'Listening — speak your reply…'
              : transcribing
                ? 'Transcribing speech…'
                : 'Type or dictate a message…'
          }
          maxLength={1200}
          className="min-h-[44px] min-w-[140px] flex-1 rounded-xl border border-white/10 bg-[#090D18] px-3.5 text-sm text-white placeholder:text-[#9AA6BE]/65 focus:border-[#7C8CFF]/60 focus:outline-none"
        />

        <button
          type="submit"
          disabled={!draft.trim() || sending || transcribing}
          aria-label="Send message"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#7C8CFF] text-[#FFFFFF] hover:bg-[#A78BFA] disabled:opacity-40 cursor-pointer"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
