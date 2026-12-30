import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Ear,
  Link2,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  Plus,
  Radio,
  Send,
  Sparkles,
  UserX,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AiPersonality,
  RoomMessage,
  RoomParticipant,
  RoomSummary,
  TokiRoomState,
  UserMood,
  VoicePersona,
} from '../types/toki';
import { PERSONALITY_MAP } from '../utils/personalityPrompts';

interface RoomsHubProps {
  uiLanguage: 'bn' | 'en';
  mood: UserMood | null;
  voicePersona: VoicePersona;
  personality: AiPersonality;
  volume: number;
  isMuted: boolean;
}

interface ActiveRoomSnapshot {
  code: string;
  name: string;
  vibe: string;
  isPublic: boolean;
  hostId: string;
  voicePersona: VoicePersona;
  personality: AiPersonality;
  tokiState: TokiRoomState;
  maxParticipants: number;
  participants: RoomParticipant[];
  messages: RoomMessage[];
}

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

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const TOKI_WAKE_REGEX = /\b(toki|tuki|hey toki|okay toki|oi toki)\b|টকি|তোকি|তুকি/i;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function RoomsHub({
  uiLanguage,
  mood,
  voicePersona,
  personality,
  volume,
  isMuted,
}: RoomsHubProps) {
  const isBn = uiLanguage === 'bn';
  const [connected, setConnected] = useState(false);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<ActiveRoomSnapshot | null>(null);
  const [tokiState, setTokiState] = useState<TokiRoomState>('idle');
  const [speakingPeers, setSpeakingPeers] = useState<Record<string, boolean>>({});
  const [statusError, setStatusError] = useState<string | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [displayName, setDisplayName] = useState(() => {
    try {
      return localStorage.getItem('toki_room_name') || '';
    } catch {
      return '';
    }
  });
  const [roomName, setRoomName] = useState('');
  const [roomVibe, setRoomVibe] = useState('Chill Adda');
  const [roomPublic, setRoomPublic] = useState(true);
  const [joinCode, setJoinCode] = useState(() => {
    try {
      const code = new URLSearchParams(window.location.search).get('room');
      return code ? code.trim().toUpperCase().slice(0, 8) : '';
    } catch {
      return '';
    }
  });
  const [chatInput, setChatInput] = useState('');
  const [micEnabled, setMicEnabled] = useState(false);
  const [handsFreeToki, setHandsFreeToki] = useState(true);
  const [talkToTokiActive, setTalkToTokiActive] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [heardPreview, setHeardPreview] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const selfIdRef = useRef<string | null>(null);
  const activeRoomRef = useRef<ActiveRoomSnapshot | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const makingOfferRef = useRef<Map<string, boolean>>(new Map());
  const ignoreOfferRef = useRef<Map<string, boolean>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserTimersRef = useRef<Map<string, number>>(new Map());
  const tokiAudioRef = useRef<HTMLAudioElement | null>(null);
  const wakeRecRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const talkRecRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const micEnabledRef = useRef(false);
  const handsFreeRef = useRef(true);
  const isMutedRef = useRef(isMuted);
  const volumeRef = useRef(volume);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selfIdRef.current = selfId;
  }, [selfId]);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    handsFreeRef.current = handsFreeToki;
  }, [handsFreeToki]);

  useEffect(() => {
    isMutedRef.current = isMuted;
    volumeRef.current = volume;
    if (tokiAudioRef.current) {
      tokiAudioRef.current.muted = isMuted;
      tokiAudioRef.current.volume = Math.max(0, Math.min(1, volume));
    }
    for (const audio of remoteAudiosRef.current.values()) {
      audio.muted = isMuted;
      audio.volume = Math.max(0, Math.min(1, volume));
    }
  }, [isMuted, volume]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const stopSpeakingMonitor = useCallback((id: string) => {
    const timer = analyserTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearInterval(timer);
      analyserTimersRef.current.delete(id);
    }
    setSpeakingPeers((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const startSpeakingMonitor = useCallback(
    (id: string, stream: MediaStream) => {
      stopSpeakingMonitor(id);
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const timer = window.setInterval(() => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          const isSpeaking = avg > 18;
          setSpeakingPeers((prev) => {
            if (Boolean(prev[id]) === isSpeaking) return prev;
            return { ...prev, [id]: isSpeaking };
          });
        }, 140);
        analyserTimersRef.current.set(id, timer);
      } catch {
        // Ignore AudioContext limitations
      }
    },
    [stopSpeakingMonitor]
  );

  const playTokiRoomAudio = useCallback(
    async (audioBase64: string | null, mimeType: string | null, fallbackText: string) => {
      if (isMutedRef.current) {
        sendWs({ type: 'room:toki_done' });
        return;
      }

      let finalBase64 = audioBase64;
      let finalMime = mimeType || 'audio/wav';

      // Fallback to /api/tts if server didn't bundle audio
      if (!finalBase64 && fallbackText.trim()) {
        try {
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: fallbackText,
              voice: activeRoomRef.current?.voicePersona ?? voicePersona,
              style: 'banter',
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
            finalBase64 = data.audioBase64 ?? null;
            finalMime = data.mimeType || 'audio/wav';
          }
        } catch {
          // ignore
        }
      }

      if (!finalBase64) {
        sendWs({ type: 'room:toki_done' });
        return;
      }

      try {
        if (tokiAudioRef.current) {
          tokiAudioRef.current.pause();
          tokiAudioRef.current = null;
        }
        const byteChars = atob(finalBase64);
        const bytes = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
          bytes[i] = byteChars.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: finalMime });
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.volume = Math.max(0, Math.min(1, volumeRef.current));
        audio.muted = isMutedRef.current;
        tokiAudioRef.current = audio;
        setTokiState('speaking');
        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (tokiAudioRef.current === audio) tokiAudioRef.current = null;
          setTokiState('idle');
          sendWs({ type: 'room:toki_done' });
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (tokiAudioRef.current === audio) tokiAudioRef.current = null;
          setTokiState('idle');
          sendWs({ type: 'room:toki_done' });
        };
        await audio.play();
        setAudioBlocked(false);
      } catch {
        setAudioBlocked(true);
        setTokiState('idle');
      }
    },
    [sendWs, voicePersona]
  );

  const stopWakeListener = useCallback(() => {
    if (wakeRecRef.current) {
      try {
        wakeRecRef.current.onend = null;
        wakeRecRef.current.stop();
      } catch {
        // ignore
      }
      wakeRecRef.current = null;
    }
  }, []);

  const startWakeListener = useCallback(() => {
    stopWakeListener();
    if (!micEnabledRef.current || !handsFreeRef.current || !activeRoomRef.current) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = false;
      rec.lang = isBn ? 'bn-BD' : 'en-US';
      rec.onresult = (ev) => {
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          if (!res?.isFinal) continue;
          const spoken = (res[0]?.transcript || '').trim();
          if (!spoken) continue;
          if (TOKI_WAKE_REGEX.test(spoken)) {
            setHeardPreview(spoken);
            window.setTimeout(() => setHeardPreview(null), 3000);
            sendWs({
              type: 'room:ask_toki',
              prompt: spoken,
              echoUserSpeech: true,
            });
          }
        }
      };
      rec.onerror = () => {
        // Auto-restart quietly if mic is still live
      };
      rec.onend = () => {
        if (micEnabledRef.current && handsFreeRef.current && activeRoomRef.current) {
          window.setTimeout(() => startWakeListener(), 500);
        }
      };
      rec.start();
      wakeRecRef.current = rec;
    } catch {
      // Browser may block concurrent speech recognition
    }
  }, [isBn, sendWs, stopWakeListener]);

  useEffect(() => {
    if (activeRoom && micEnabled && handsFreeToki) {
      startWakeListener();
    } else {
      stopWakeListener();
    }
    return () => stopWakeListener();
  }, [activeRoom, handsFreeToki, micEnabled, startWakeListener, stopWakeListener]);

  const cleanupPeer = useCallback(
    (peerId: string) => {
      stopSpeakingMonitor(peerId);
      makingOfferRef.current.delete(peerId);
      ignoreOfferRef.current.delete(peerId);
      const pc = peersRef.current.get(peerId);
      if (pc) {
        pc.close();
        peersRef.current.delete(peerId);
      }
      const audio = remoteAudiosRef.current.get(peerId);
      if (audio) {
        audio.srcObject = null;
        audio.remove();
        remoteAudiosRef.current.delete(peerId);
      }
    },
    [stopSpeakingMonitor]
  );

  const cleanupAllMedia = useCallback(() => {
    stopWakeListener();
    if (talkRecRef.current) {
      try {
        talkRecRef.current.stop();
      } catch {
        // ignore
      }
      talkRecRef.current = null;
    }
    setTalkToTokiActive(false);
    if (tokiAudioRef.current) {
      tokiAudioRef.current.pause();
      tokiAudioRef.current = null;
    }
    for (const id of Array.from(peersRef.current.keys())) cleanupPeer(id);
    if (selfIdRef.current) stopSpeakingMonitor(selfIdRef.current);
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setMicEnabled(false);
    setTokiState('idle');
  }, [cleanupPeer, stopSpeakingMonitor, stopWakeListener]);

  const createPeerConnection = useCallback(
    (peerId: string, shouldNegotiateNow: boolean) => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_CONFIG);
      peersRef.current.set(peerId, pc);

      // Always allocate an audio transceiver so voice works smoothly both ways even before mic is toggled
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWs({
            type: 'room:signal',
            targetId: peerId,
            signal: { candidate: e.candidate },
          });
        }
      };

      pc.onnegotiationneeded = async () => {
        try {
          makingOfferRef.current.set(peerId, true);
          await pc.setLocalDescription();
          if (pc.localDescription) {
            sendWs({
              type: 'room:signal',
              targetId: peerId,
              signal: { sdp: pc.localDescription },
            });
          }
        } catch {
          // Ignore negotiation race
        } finally {
          makingOfferRef.current.set(peerId, false);
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0] || new MediaStream([e.track]);
        let audio = remoteAudiosRef.current.get(peerId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          remoteAudiosRef.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        audio.muted = isMutedRef.current;
        audio.volume = Math.max(0, Math.min(1, volumeRef.current));
        audio
          .play()
          .then(() => setAudioBlocked(false))
          .catch(() => setAudioBlocked(true));
        startSpeakingMonitor(peerId, stream);
      };

      if (shouldNegotiateNow) {
        void (async () => {
          try {
            makingOfferRef.current.set(peerId, true);
            const offer = await pc.createOffer({ offerToReceiveAudio: true });
            await pc.setLocalDescription(offer);
            sendWs({ type: 'room:signal', targetId: peerId, signal: { sdp: offer } });
          } catch {
            // Ignore race
          } finally {
            makingOfferRef.current.set(peerId, false);
          }
        })();
      }

      return pc;
    },
    [sendWs, startSpeakingMonitor]
  );

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/rooms`);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setStatusError(null);
    };

    ws.onclose = () => {
      setConnected(false);
    };

    ws.onmessage = async (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = msg.type;
      if (type === 'room:welcome') {
        const pid = String(msg.participantId || '');
        setSelfId(pid);
        selfIdRef.current = pid;
        setRooms(Array.isArray(msg.rooms) ? (msg.rooms as RoomSummary[]) : []);
      } else if (type === 'room:list') {
        setRooms(Array.isArray(msg.rooms) ? (msg.rooms as RoomSummary[]) : []);
      } else if (type === 'room:joined') {
        setStatusError(null);
        const pid = String(msg.participantId || '');
        setSelfId(pid);
        selfIdRef.current = pid;
        const snap = msg.room as ActiveRoomSnapshot;
        setActiveRoom(snap);
        setTokiState(snap.tokiState || 'idle');
        const existingPeers = Array.isArray(msg.existingPeerIds)
          ? (msg.existingPeerIds as string[])
          : [];
        for (const peerId of existingPeers) {
          createPeerConnection(peerId, true);
        }
      } else if (type === 'room:state') {
        const snap = msg.room as ActiveRoomSnapshot;
        setActiveRoom(snap);
        if (snap.tokiState) setTokiState(snap.tokiState);
      } else if (type === 'room:toki_state') {
        setTokiState((msg.state as TokiRoomState) || 'idle');
      } else if (type === 'room:toki_audio') {
        const audioBase64 = typeof msg.audioBase64 === 'string' ? msg.audioBase64 : null;
        const mimeType = typeof msg.mimeType === 'string' ? msg.mimeType : null;
        const text = typeof msg.text === 'string' ? msg.text : '';
        void playTokiRoomAudio(audioBase64, mimeType, text);
      } else if (type === 'room:message') {
        const incoming = msg.message as RoomMessage;
        setActiveRoom((prev) =>
          prev ? { ...prev, messages: [...prev.messages, incoming] } : prev
        );
      } else if (type === 'room:peer_left') {
        cleanupPeer(String(msg.peerId || ''));
      } else if (type === 'room:left') {
        cleanupAllMedia();
        setActiveRoom(null);
        if (Array.isArray(msg.rooms)) setRooms(msg.rooms as RoomSummary[]);
      } else if (type === 'room:error') {
        setStatusError(String(msg.message || 'Room error'));
      } else if (type === 'room:signal') {
        const fromId = String(msg.fromId || '');
        const signal = msg.signal as {
          sdp?: RTCSessionDescriptionInit;
          candidate?: RTCIceCandidateInit;
        };
        if (!fromId || !signal) return;
        const pc = createPeerConnection(fromId, false);
        // Perfect Negotiation: deterministic polite peer avoids glare with 5 simultaneous friends
        const polite = (selfIdRef.current || '') < fromId;
        try {
          if (signal.sdp) {
            const readyForOffer =
              !makingOfferRef.current.get(fromId) &&
              (pc.signalingState === 'stable' || false);
            const offerCollision = signal.sdp.type === 'offer' && !readyForOffer;
            const ignore = !polite && offerCollision;
            ignoreOfferRef.current.set(fromId, ignore);
            if (ignore) return;

            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            if (signal.sdp.type === 'offer') {
              await pc.setLocalDescription();
              if (pc.localDescription) {
                sendWs({
                  type: 'room:signal',
                  targetId: fromId,
                  signal: { sdp: pc.localDescription },
                });
              }
            }
          } else if (signal.candidate) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } catch {
              if (!ignoreOfferRef.current.get(fromId)) {
                // ignore stale candidate
              }
            }
          }
        } catch {
          // Ignore stale ICE/SDP messages
        }
      }
    };

    return () => {
      cleanupAllMedia();
      ws.close();
      wsRef.current = null;
    };
  }, [cleanupAllMedia, cleanupPeer, createPeerConnection, playTokiRoomAudio, sendWs]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeRoom?.messages.length]);

  const persistName = (name: string) => {
    setDisplayName(name);
    try {
      localStorage.setItem('toki_room_name', name);
    } catch {
      // ignore
    }
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusError(null);
    sendWs({
      type: 'room:create',
      name: roomName.trim() || (isBn ? 'ঢাকা ভয়েস সার্কেল' : 'Dhaka Voice Circle'),
      vibe: roomVibe,
      isPublic: roomPublic,
      displayName: displayName.trim() || 'Friend 1',
      mood,
      voicePersona,
      personality,
    });
  };

  const handleJoinRoom = (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setStatusError(null);
    sendWs({
      type: 'room:join',
      code: clean,
      displayName: displayName.trim() || 'Friend',
      mood,
    });
  };

  const toggleMic = async () => {
    if (!activeRoom) return;
    if (micEnabled && localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = false;
      });
      setMicEnabled(false);
      if (selfIdRef.current) stopSpeakingMonitor(selfIdRef.current);
      sendWs({ type: 'room:mute', muted: true });
      return;
    }

    try {
      if (!localStreamRef.current) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        localStreamRef.current = stream;

        for (const [peerId, pc] of peersRef.current.entries()) {
          const audioTrack = stream.getAudioTracks()[0];
          const existingTransceiver = pc.getTransceivers().find((t) => t.receiver.track.kind === 'audio');
          if (existingTransceiver && audioTrack) {
            existingTransceiver.direction = 'sendrecv';
            await existingTransceiver.sender.replaceTrack(audioTrack);
          } else {
            stream.getTracks().forEach((track) => pc.addTrack(track, stream));
          }
          try {
            makingOfferRef.current.set(peerId, true);
            const offer = await pc.createOffer({ offerToReceiveAudio: true });
            await pc.setLocalDescription(offer);
            sendWs({ type: 'room:signal', targetId: peerId, signal: { sdp: offer } });
          } catch {
            // handled via polite negotiation
          } finally {
            makingOfferRef.current.set(peerId, false);
          }
        }
      } else {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
      }
      if (selfIdRef.current && localStreamRef.current) {
        startSpeakingMonitor(selfIdRef.current, localStreamRef.current);
      }
      setMicEnabled(true);
      sendWs({ type: 'room:mute', muted: false });
    } catch {
      setStatusError(
        isBn
          ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে মাইক অন করো।'
          : 'Microphone access denied. Enable mic permission in your browser.'
      );
    }
  };

  const handleOneTapTalkToToki = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setStatusError(
        isBn
          ? 'তোমার ব্রাউজারে স্পিচ রিকগনিশন নেই — নিচে লিখে টকিকে ডাকো।'
          : 'Voice dictation is unavailable in this browser — type below and press Ask Toki.'
      );
      return;
    }
    if (talkToTokiActive && talkRecRef.current) {
      talkRecRef.current.stop();
      setTalkToTokiActive(false);
      return;
    }

    stopWakeListener();
    setStatusError(null);
    setTalkToTokiActive(true);
    try {
      const rec = new Ctor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = isBn ? 'bn-BD' : 'en-US';
      rec.onresult = (ev) => {
        const spoken = (ev.results[0]?.[0]?.transcript || '').trim();
        if (spoken) {
          sendWs({ type: 'room:ask_toki', prompt: spoken, echoUserSpeech: true });
        }
      };
      rec.onerror = () => setTalkToTokiActive(false);
      rec.onend = () => {
        setTalkToTokiActive(false);
        talkRecRef.current = null;
        if (micEnabledRef.current && handsFreeRef.current && activeRoomRef.current) {
          startWakeListener();
        }
      };
      talkRecRef.current = rec;
      rec.start();
    } catch {
      setTalkToTokiActive(false);
    }
  };

  const handleUnlockAudio = () => {
    for (const audio of remoteAudiosRef.current.values()) {
      void audio.play().catch(() => {});
    }
    if (tokiAudioRef.current) {
      void tokiAudioRef.current.play().catch(() => {});
    }
    setAudioBlocked(false);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    sendWs({ type: 'room:chat', text: chatInput.trim() });
    setChatInput('');
  };

  const handleAskToki = () => {
    if (tokiState === 'thinking') return;
    const prompt =
      chatInput.trim() ||
      (isBn
        ? 'টকি, আমাদের সবার সাথে একটু মজার আড্ডা দাও বা একটা প্রশ্ন করো!'
        : 'Hey Toki! Jump into the circle with a fun question or joke for us.');
    sendWs({ type: 'room:ask_toki', prompt, echoUserSpeech: Boolean(chatInput.trim()) });
    setChatInput('');
  };

  const handleCopyCode = () => {
    if (!activeRoom) return;
    void navigator.clipboard.writeText(activeRoom.code).then(() => {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    });
  };

  const handleCopyInviteLink = () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${activeRoom.code}`;
    void navigator.clipboard.writeText(url).then(() => {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    });
  };

  // Build 6 visual seats: up to 5 real friends + empty open slots + Toki AI as permanent 6th friend!
  const emptySeatCount = activeRoom
    ? Math.max(0, 5 - activeRoom.participants.length)
    : 0;
  const activePersMeta = PERSONALITY_MAP[activeRoom?.personality ?? personality];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.02em] text-[#34D399]">
            {isBn
              ? 'ভয়েস সার্কেল · ৫ জন বন্ধু + টকি এআই'
              : 'Voice Circle · 5 Friends + Toki AI'}
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
            {isBn ? 'লাইভ গ্রুপ ' : 'Live Voice '}
            <span className="text-[#7C8CFF]">Rooms</span>
          </h1>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-[#9AA6BE]">
          <Radio
            className={`h-3.5 w-3.5 ${connected ? 'text-emerald-400' : 'text-amber-300'}`}
            aria-hidden="true"
          />
          <span>
            {connected
              ? isBn
                ? 'রিয়েল-টাইম ভয়েস সার্ভার যুক্ত'
                : 'Live voice signaling ready'
              : isBn
                ? 'সংযোগ হচ্ছে...'
                : 'Connecting...'}
          </span>
        </span>
      </div>

      {statusError && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {statusError}
        </p>
      )}

      {audioBlocked && activeRoom && (
        <button
          type="button"
          onClick={handleUnlockAudio}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-semibold text-amber-100 hover:bg-amber-400/20 cursor-pointer"
        >
          <Volume2 className="h-4 w-4" aria-hidden="true" />
          <span>
            {isBn
              ? 'বন্ধু ও টকির কণ্ঠ শুনতে এখানে ট্যাপ করো'
              : 'Tap to enable live friend & Toki voice audio'}
          </span>
        </button>
      )}

      {!activeRoom ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Create Room */}
          <form
            onSubmit={handleCreateRoom}
            className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-3.5"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'ভয়েস রুম তৈরি করো (৫ বন্ধু + টকি)' : 'Create Voice Circle (5 Friends + Toki)'}
              </h2>
              <p className="text-xs text-[#9AA6BE]">
                {isBn
                  ? '৫ জন বন্ধু ভয়েসে যুক্ত হতে পারবে, আর টকি এআই ৬ষ্ঠ বন্ধু হিসেবে সবার সাথে কথা বলবে।'
                  : 'Up to 5 friends connect via live voice while Toki AI joins as your 6th voice friend.'}
              </p>
            </div>
            <input
              type="text"
              value={displayName}
              onChange={(e) => persistName(e.target.value)}
              maxLength={28}
              placeholder={isBn ? 'তোমার নাম' : 'Your display name'}
              className="w-full rounded-xl border border-white/10 bg-[#06070B] px-3.5 py-2.5 text-xs text-white placeholder:text-[#64748B]"
            />
            <input
              type="text"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              maxLength={48}
              placeholder={isBn ? 'রুমের নাম (যেমন: রাতের চা আড্ডা)' : 'Room name (e.g., Rooftop Cha)'}
              className="w-full rounded-xl border border-white/10 bg-[#06070B] px-3.5 py-2.5 text-xs text-white placeholder:text-[#64748B]"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={roomVibe}
                onChange={(e) => setRoomVibe(e.target.value)}
                className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white"
              >
                <option value="Chill Adda">Chill Adda</option>
                <option value="Late Night Voice">Late Night Voice</option>
                <option value="Games & Trivia">Games & Trivia</option>
                <option value="Study Sprint">Study Sprint</option>
              </select>
              <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white/90 cursor-pointer">
                <input
                  type="checkbox"
                  checked={roomPublic}
                  onChange={(e) => setRoomPublic(e.target.checked)}
                />
                <span>{isBn ? 'পাবলিক রুম' : 'Public Room'}</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={!connected}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#7C8CFF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isBn ? 'রুম চালু করো' : 'Launch Voice Circle'}</span>
            </button>
          </form>

          {/* Join by Code & Public Rooms */}
          <div className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4">
            <div className="space-y-2.5">
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'কোড দিয়ে যুক্ত হও' : 'Join with Invite Code'}
              </h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={8}
                  placeholder="ABC123"
                  className="flex-1 rounded-xl border border-white/10 bg-[#06070B] px-3.5 py-2.5 text-xs uppercase tracking-widest text-white placeholder:text-[#64748B]"
                />
                <button
                  type="button"
                  disabled={!connected || !joinCode.trim()}
                  onClick={() => handleJoinRoom(joinCode)}
                  className="rounded-xl bg-white/[0.1] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#7C8CFF]/30 cursor-pointer disabled:opacity-50"
                >
                  {isBn ? 'জয়েন' : 'Join'}
                </button>
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-4 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#9AA6BE]">
                {isBn ? 'সক্রিয় পাবলিক রুম' : 'Active Public Circles'}
              </h3>
              {rooms.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-[#9AA6BE]">
                  {isBn
                    ? 'এই মুহূর্তে কোনো পাবলিক রুম খোলা নেই। প্রথম রুমটি খুলে ৫ জন বন্ধুকে কোড পাঠাও!'
                    : 'No public circles open yet. Start one and invite up to 5 friends + Toki AI.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {rooms.map((r) => (
                    <li
                      key={r.code}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-white">{r.name}</p>
                        <p className="text-[11px] text-[#9AA6BE]">
                          {r.vibe} · {r.participantCount}/{r.maxParticipants} Friends + Toki · Host:{' '}
                          {r.hostName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleJoinRoom(r.code)}
                        className="rounded-lg border border-[#7C8CFF]/40 px-3 py-1 text-xs font-semibold text-[#7C8CFF] hover:bg-[#7C8CFF]/15 cursor-pointer"
                      >
                        {isBn ? 'ঢোকো' : 'Join'}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Top Room Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#0D111C]/85 px-5 py-3.5">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7C8CFF]">
                {activeRoom.vibe} · {activeRoom.participants.length}/5{' '}
                {isBn ? 'বন্ধু + টকি এআই' : 'Friends + Toki AI'}
              </p>
              <h2 className="truncate text-lg font-bold text-white">{activeRoom.name}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-mono font-semibold text-white hover:border-[#7C8CFF]/50 cursor-pointer"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{activeRoom.code}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-white hover:border-[#7C8CFF]/50 cursor-pointer"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
                <span>{isBn ? 'ইনভাইট লিংক' : 'Copy Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => sendWs({ type: 'room:leave' })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isBn ? 'বের হও' : 'Leave'}</span>
              </button>
            </div>
          </div>

          {/* 6-Seat Live Voice Circle (5 Friends + Toki AI as the 6th Friend!) */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {/* Toki AI Permanent Friend Seat */}
            <div
              className={`relative flex flex-col items-center justify-center rounded-2xl border p-4 text-center transition-all ${
                tokiState === 'speaking'
                  ? 'border-[#A78BFA] bg-gradient-to-b from-[#7C8CFF]/25 to-[#F472B6]/15 shadow-[0_0_28px_rgba(167,139,250,0.45)]'
                  : tokiState === 'thinking'
                    ? 'border-[#7C8CFF]/70 bg-[#7C8CFF]/15'
                    : 'border-[#7C8CFF]/35 bg-[#0D111C]/90'
              }`}
            >
              <div
                className={`relative flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-tr from-[#4E8BFF] via-[#A78BFA] to-[#F472B6] ${
                  tokiState === 'speaking' ? 'animate-pulse scale-105' : ''
                }`}
              >
                {tokiState === 'thinking' ? (
                  <Loader2 className="h-6 w-6 animate-spin text-white" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-6 w-6 text-white" aria-hidden="true" />
                )}
              </div>
              <p className="mt-2.5 text-xs font-bold text-white">Toki AI</p>
              <p className="text-[11px] text-[#C4B5FD]">
                {tokiState === 'speaking'
                  ? isBn
                    ? 'কথা বলছে...'
                    : 'Speaking...'
                  : tokiState === 'thinking'
                    ? isBn
                      ? 'ভাবছে...'
                      : 'Thinking...'
                    : isBn
                      ? activePersMeta.nameBn
                      : activePersMeta.nameEn}
              </p>
            </div>

            {/* Connected Human Friends (up to 5) */}
            {activeRoom.participants.map((p) => {
              const isSelf = p.id === selfId;
              const isSpeaking = Boolean(speakingPeers[p.id]) && !p.muted;
              const canKick = activeRoom.hostId === selfId && !isSelf;
              const initials = p.displayName
                .split(/\s+/)
                .slice(0, 2)
                .map((s) => s[0]?.toUpperCase() || '')
                .join('');
              return (
                <div
                  key={p.id}
                  className={`relative flex flex-col items-center justify-center rounded-2xl border p-4 text-center transition-all ${
                    isSpeaking
                      ? 'border-emerald-400 bg-emerald-500/15 shadow-[0_0_24px_rgba(52,211,153,0.35)]'
                      : 'border-white/[0.08] bg-[#0D111C]/80'
                  }`}
                >
                  {canKick && (
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'room:kick', targetId: p.id })}
                      className="absolute right-2 top-2 rounded-lg p-1 text-[#9AA6BE] hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                      aria-label={`Remove ${p.displayName}`}
                    >
                      <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <div
                    className={`relative flex h-14 w-14 items-center justify-center rounded-full border text-sm font-bold text-white ${
                      isSpeaking
                        ? 'border-emerald-400 bg-emerald-500/30 scale-105'
                        : 'border-white/15 bg-white/[0.07]'
                    }`}
                  >
                    {initials || 'F'}
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#06070B] bg-[#0D111C]">
                      {p.muted ? (
                        <MicOff className="h-3 w-3 text-[#64748B]" aria-hidden="true" />
                      ) : (
                        <Mic className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                      )}
                    </span>
                  </div>
                  <p className="mt-2.5 max-w-full truncate text-xs font-semibold text-white">
                    {p.displayName} {isSelf ? (isBn ? '(তুমি)' : '(You)') : ''}
                  </p>
                  <p className="text-[11px] text-[#9AA6BE]">
                    {p.isHost ? (isBn ? 'হোস্ট' : 'Host') : isBn ? 'বন্ধু' : 'Friend'}
                  </p>
                </div>
              );
            })}

            {/* Empty Friend Seats (shows room capacity cleanly up to 5 friends) */}
            {Array.from({ length: emptySeatCount }).map((_, idx) => (
              <button
                key={`empty-${idx}`}
                type="button"
                onClick={handleCopyInviteLink}
                className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/[0.1] bg-white/[0.015] p-4 text-center transition-colors hover:border-[#7C8CFF]/45 cursor-pointer"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-dashed border-white/15 text-[#64748B]">
                  <Plus className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-2.5 text-xs font-medium text-[#9AA6BE]">
                  {isBn ? 'বন্ধুকে ডাকো' : 'Invite Friend'}
                </p>
                <p className="text-[11px] text-[#64748B]">{activeRoom.code}</p>
              </button>
            ))}
          </div>

          {/* Voice Action Bar */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-3.5">
            <button
              type="button"
              onClick={() => void toggleMic()}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold cursor-pointer ${
                micEnabled
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                  : 'border-white/15 bg-white/[0.05] text-white hover:border-[#7C8CFF]/50'
              }`}
            >
              {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              <span>
                {micEnabled
                  ? isBn
                    ? 'মাইক চালু (মিউট করো)'
                    : 'Mic On — Mute'
                  : isBn
                    ? 'ভয়েসে কথা বলো'
                    : 'Join Voice Mic'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOneTapTalkToToki}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold cursor-pointer ${
                talkToTokiActive
                  ? 'border-[#F472B6] bg-[#F472B6]/20 text-white animate-pulse'
                  : 'border-[#A78BFA]/50 bg-[#A78BFA]/15 text-white hover:bg-[#A78BFA]/25'
              }`}
            >
              <Sparkles className="h-4 w-4 text-[#A78BFA]" aria-hidden="true" />
              <span>
                {talkToTokiActive
                  ? isBn
                    ? 'শুনছি... বলো'
                    : 'Listening for Toki...'
                  : isBn
                    ? 'টকির সাথে মুখে বলো'
                    : 'Speak to Toki'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setHandsFreeToki((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium cursor-pointer ${
                handsFreeToki
                  ? 'border-[#7C8CFF]/45 bg-[#7C8CFF]/12 text-[#C7D2FE]'
                  : 'border-white/10 text-[#9AA6BE]'
              }`}
              title={
                isBn
                  ? 'মাইক চালু থাকলে "টকি..." বললেই টকি সবার সামনে উত্তর দেবে'
                  : 'When mic is on, saying "Toki..." makes Toki reply aloud to the room'
              }
            >
              <Ear className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {handsFreeToki
                  ? isBn
                    ? 'হ্যান্ডস-ফ্রি: "টকি" অন'
                    : 'Auto "Toki" Wake: On'
                  : isBn
                    ? 'হ্যান্ডস-ফ্রি: অফ'
                    : 'Auto "Toki" Wake: Off'}
              </span>
            </button>

            <div className="ml-auto flex items-center gap-1.5 text-[11px] text-[#9AA6BE]">
              {isMuted ? (
                <VolumeX className="h-4 w-4 text-rose-300" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#7C8CFF]" aria-hidden="true" />
              )}
              <span>{isMuted ? (isBn ? 'মিউট' : 'Muted') : `${Math.round(volume * 100)}%`}</span>
            </div>
          </div>

          {heardPreview && (
            <p className="text-xs text-[#A78BFA]">
              {isBn ? 'টকি শুনেছে: ' : 'Toki heard: '}“{heardPreview}”
            </p>
          )}

          {/* Shared Live Conversation Feed + Text / Toki Input */}
          <section className="flex flex-col rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 overflow-hidden min-h-[300px]">
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 max-h-[360px]">
              {activeRoom.messages.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#9AA6BE]">
                  {isBn
                    ? 'মাইক অন করে বন্ধুদের সাথে কথা বলো — যেকোনো সময় "টকি..." বলে ডাকলে টকিও সবার সাথে কথা বলবে!'
                    : 'Turn on your mic to talk with all 5 friends — say “Toki...” anytime and Toki joins in aloud!'}
                </p>
              ) : (
                activeRoom.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl border px-3.5 py-2.5 ${
                      m.isToki
                        ? 'border-[#A78BFA]/45 bg-[#A78BFA]/10'
                        : m.senderId === selfId
                          ? 'border-white/15 bg-white/[0.06] ml-8'
                          : 'border-white/[0.07] bg-white/[0.02] mr-8'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-semibold ${
                        m.isToki ? 'text-[#C4B5FD]' : 'text-[#9AA6BE]'
                      }`}
                    >
                      {m.senderName}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/95 break-words">
                      {m.text}
                    </p>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={handleSendChat}
              className="flex flex-wrap items-center gap-2 border-t border-white/[0.07] bg-[#06070B]/80 p-3"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={400}
                placeholder={
                  isBn
                    ? 'সবাইকে মেসেজ লেখো বা "টকি..." দিয়ে প্রশ্ন করো'
                    : 'Message the circle or mention "Toki" so Toki speaks...'
                }
                className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#0D111C] px-3.5 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#7C8CFF] focus:outline-none"
              />
              <button
                type="button"
                disabled={tokiState === 'thinking'}
                onClick={handleAskToki}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#A78BFA]/45 bg-[#A78BFA]/15 px-3 py-2 text-xs font-semibold text-white hover:bg-[#A78BFA]/25 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
                <span>{tokiState === 'thinking' ? '...' : isBn ? 'টকিকে বলো' : 'Ask Toki'}</span>
              </button>
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-xl bg-[#7C8CFF] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer"
                aria-label="Send message"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          </section>

          <p className="text-[11px] text-[#9AA6BE]">
            {isBn
              ? 'টিপস: ৫ জন বন্ধু একই লিংক দিয়ে রুমে ঢুকে মাইক অন করলে সবাই সবার কথা সরাসরি শুনতে পাবে। মাইক চালু রেখে "টকি..." বললেই টকি সবার সামনে নিজের কণ্ঠে কথা বলবে।'
              : 'Tip: Share the invite link so up to 5 friends hear each other live over WebRTC. With mic on, saying “Toki...” makes Toki reply aloud to the whole circle.'}
          </p>
        </div>
      )}
    </div>
  );
}
