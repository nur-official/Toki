import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { OperationType, auth, db, googleProvider, handleFirestoreError, testConnection } from '../lib/firebase';
import {
  deleteAccountData,
  ensureUserProfile,
  sendVoiceConnectMessage,
  setPresenceState,
} from '../lib/voiceConnectService';
import { playMessageNotificationChime } from '../utils/audio';
import type { VoicePersona } from '../types/toki';
import type {
  ConnectedFriendView,
  Conversation,
  FriendRequest,
  Friendship,
  UserBlock,
  UserPrivateInfo,
  UserPublicProfile,
  VoiceProfile,
} from '../types/voiceConnect';

export interface VoiceConnectNotification {
  id: string;
  senderName: string;
  title: string;
  body: string;
  conversationId: string;
  timestampMs: number;
}

const VC_SESSION_FLAG_KEY = 'toki_vc_signed_in';

export function useVoiceConnect(
  initialInviteCode?: string | null,
  defaultTokiPersona: VoicePersona = 'Zephyr'
) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserPublicProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile | null>(null);
  const defaultPersonaRef = useRef<VoicePersona>(defaultTokiPersona);

  useEffect(() => {
    defaultPersonaRef.current = defaultTokiPersona;
  }, [defaultTokiPersona]);

  const [friendshipsA, setFriendshipsA] = useState<Friendship[]>([]);
  const [friendshipsB, setFriendshipsB] = useState<Friendship[]>([]);
  const [convsA, setConvsA] = useState<Conversation[]>([]);
  const [convsB, setConvsB] = useState<Conversation[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<UserBlock[]>([]);
  const [friendPresenceMap, setFriendPresenceMap] = useState<Record<string, 'online' | 'offline'>>({});

  const [loadingProfile, setLoadingProfile] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notification, setNotification] = useState<VoiceConnectNotification | null>(null);
  const [pendingInvite, setPendingInvite] = useState<string | null>(initialInviteCode ?? null);

  const prevUnreadByConvRef = useRef<Map<string, number>>(new Map());
  const pushEnabledRef = useRef(true);

  useEffect(() => {
    pushEnabledRef.current = privateInfo?.pushEnabled ?? true;
  }, [privateInfo?.pushEnabled]);

  // Run connectivity test once
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        try {
          localStorage.removeItem(VC_SESSION_FLAG_KEY);
        } catch {
          // Ignore storage errors
        }
        setProfile(null);
        setPrivateInfo(null);
        setVoiceProfile(null);
        setFriendshipsA([]);
        setFriendshipsB([]);
        setConvsA([]);
        setConvsB([]);
        setIncomingRequests([]);
        setOutgoingRequests([]);
        setBlockedUsers([]);
        setFriendPresenceMap({});
        prevUnreadByConvRef.current.clear();
        return;
      }

      try {
        localStorage.setItem(VC_SESSION_FLAG_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      setLoadingProfile(true);
      setAuthError(null);
      try {
        const loaded = await ensureUserProfile(nextUser, defaultPersonaRef.current);
        setProfile(loaded.profile);
        setPrivateInfo(loaded.privateInfo);
        setVoiceProfile(loaded.voiceProfile);
      } catch (err) {
        setAuthError(
          err instanceof Error ? 'Could not initialize your Voice Connect profile.' : 'Profile error.'
        );
      } finally {
        setLoadingProfile(false);
      }
    });
    return unsubscribe;
  }, []);

  // Mark presence offline on tab close
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!uid) return;
    const onVisibility = () => {
      void setPresenceState(uid, document.visibilityState === 'visible' ? 'online' : 'offline');
    };
    const onBeforeUnload = () => {
      void setPresenceState(uid, 'offline');
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [uid]);

  // Live Firestore subscriptions (strictly gated on authReady && uid, bounded with limit())
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (snap.exists()) {
            setProfile(snap.data() as UserPublicProfile);
          }
        },
        (error) => {
          console.warn('User profile listener error:', error.message);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid, 'private', 'info'),
        (snap) => {
          if (snap.exists()) {
            setPrivateInfo(snap.data() as UserPrivateInfo);
          }
        },
        (error) => {
          console.warn('Private info listener error:', error.message);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'voice_profile', uid),
        (snap) => {
          if (snap.exists()) {
            setVoiceProfile(snap.data() as VoiceProfile);
          }
        },
        (error) => {
          console.warn('Voice profile listener error:', error.message);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'friendships'), where('userA', '==', uid), limit(10)),
        (snap) => {
          setFriendshipsA(snap.docs.map((d) => d.data() as Friendship));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'friendships');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'friendships'), where('userB', '==', uid), limit(10)),
        (snap) => {
          setFriendshipsB(snap.docs.map((d) => d.data() as Friendship));
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'friendships');
        }
      )
    );

    const handleConvSnapshot = (list: Conversation[], isA: boolean) => {
      if (isA) setConvsA(list);
      else setConvsB(list);

      for (const conv of list) {
        const unread = isA ? conv.unreadForA : conv.unreadForB;
        const prev = prevUnreadByConvRef.current.get(conv.conversationId) ?? unread;
        prevUnreadByConvRef.current.set(conv.conversationId, unread);

        if (unread > prev && conv.lastSenderUid && conv.lastSenderUid !== uid) {
          const senderName = isA ? conv.participantBName : conv.participantAName;
          const title = `${senderName} sent a message`;
          const body = conv.lastMessageText || 'Open to listen with Toki AI.';

          if (pushEnabledRef.current) {
            playMessageNotificationChime();
            setNotification({
              id: `${conv.conversationId}-${Date.now()}`,
              senderName,
              title,
              body,
              conversationId: conv.conversationId,
              timestampMs: Date.now(),
            });
            if (
              typeof Notification !== 'undefined' &&
              Notification.permission === 'granted' &&
              document.visibilityState !== 'visible'
            ) {
              try {
                new Notification(title, { body, icon: './icon.svg' });
              } catch {
                // Ignore Notification errors on restricted iframes
              }
            }
          }
        }
      }
    };

    unsubs.push(
      onSnapshot(
        query(collection(db, 'conversations'), where('participantA', '==', uid), limit(10)),
        (snap) => {
          handleConvSnapshot(
            snap.docs.map((d) => d.data() as Conversation),
            true
          );
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'conversations');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'conversations'), where('participantB', '==', uid), limit(10)),
        (snap) => {
          handleConvSnapshot(
            snap.docs.map((d) => d.data() as Conversation),
            false
          );
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'conversations');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'friend_requests'), where('toUid', '==', uid), limit(25)),
        (snap) => {
          setIncomingRequests(
            snap.docs
              .map((d) => d.data() as FriendRequest)
              .filter((r) => r.status === 'pending')
          );
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'friend_requests');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'friend_requests'), where('fromUid', '==', uid), limit(25)),
        (snap) => {
          setOutgoingRequests(
            snap.docs
              .map((d) => d.data() as FriendRequest)
              .filter((r) => r.status === 'pending')
          );
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'friend_requests');
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'blocks'), limit(50)),
        (snap) => {
          setBlockedUsers(snap.docs.map((d) => d.data() as UserBlock));
        },
        (error) => {
          console.warn('Blocks listener error:', error.message);
        }
      )
    );

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, uid]);

  const activeFriendships = useMemo(() => {
    const merged = new Map<string, Friendship>();
    for (const f of [...friendshipsA, ...friendshipsB]) {
      if (f.status === 'active') {
        merged.set(f.friendshipId, f);
      }
    }
    return Array.from(merged.values());
  }, [friendshipsA, friendshipsB]);

  const conversationsById = useMemo(() => {
    const map = new Map<string, Conversation>();
    for (const c of [...convsA, ...convsB]) {
      map.set(c.conversationId, c);
    }
    return map;
  }, [convsA, convsB]);

  // Listen to online/offline status for at most 3 accepted friends
  const friendUidsKey = activeFriendships
    .map((f) => (f.userA === uid ? f.userB : f.userA))
    .sort()
    .join(',');

  useEffect(() => {
    if (!authReady || !uid || !friendUidsKey) {
      setFriendPresenceMap({});
      return;
    }
    const ids = friendUidsKey.split(',').filter(Boolean).slice(0, 3);
    const unsubs = ids.map((fUid) =>
      onSnapshot(
        doc(db, 'users', fUid),
        (snap) => {
          if (snap.exists()) {
            const p = snap.data() as UserPublicProfile;
            setFriendPresenceMap((prev) => ({
              ...prev,
              [fUid]: p.presenceState === 'online' ? 'online' : 'offline',
            }));
          }
        },
        () => undefined
      )
    );
    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, uid, friendUidsKey]);

  const connectedFriends = useMemo<ConnectedFriendView[]>(() => {
    if (!uid) return [];
    return activeFriendships
      .map((f) => {
        const isA = f.userA === uid;
        const friendUid = isA ? f.userB : f.userA;
        const conv = conversationsById.get(f.friendshipId);
        const unreadCount = conv ? (isA ? conv.unreadForA : conv.unreadForB) : 0;
        const lastMessageAtMs = conv?.lastMessageAt?.toMillis?.() ?? 0;
        return {
          friendshipId: f.friendshipId,
          friendUid,
          tokiId: isA ? f.userBTokiId : f.userATokiId,
          displayName: isA ? f.userBName : f.userAName,
          photoUrl: isA ? f.userBPhotoUrl : f.userAPhotoUrl,
          presenceState: friendPresenceMap[friendUid] ?? 'offline',
          unreadCount,
          lastMessageText: conv?.lastMessageText ?? '',
          lastMessageType: conv?.lastMessageType ?? 'none',
          lastMessageAtMs,
        };
      })
      .sort((a, b) => b.lastMessageAtMs - a.lastMessageAtMs);
  }, [activeFriendships, conversationsById, friendPresenceMap, uid]);

  const totalUnreadCount = useMemo(
    () => connectedFriends.reduce((sum, f) => sum + f.unreadCount, 0),
    [connectedFriends]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthError(
        msg.includes('popup-closed-by-user')
          ? 'Sign-in popup was closed before completing.'
          : msg
      );
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Email/Password sign-in is not enabled in the Firebase Console yet. Please use Google Sign-In or enable Email/Password under Authentication > Sign-in method.'
        );
      } else {
        setAuthError('Invalid email or password. Please try again.');
      }
    }
  }, []);

  const signUpWithEmail = useCallback(async (name: string, email: string, password: string) => {
    setAuthError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
      }
      await sendEmailVerification(cred.user).catch(() => undefined);
    } catch (err) {
      const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Email/Password sign-in is not enabled in the Firebase Console yet. Please use Google Sign-In or enable Email/Password under Authentication > Sign-in method.'
        );
      } else if (code === 'auth/email-already-in-use') {
        setAuthError('An account with this email already exists. Try signing in instead.');
      } else if (code === 'auth/weak-password') {
        setAuthError('Please choose a password with at least 6 characters.');
      } else {
        setAuthError('Could not create account. Please check your details and try again.');
      }
    }
  }, []);

  const logout = useCallback(async () => {
    if (uid) {
      await setPresenceState(uid, 'offline');
    }
    await signOut(auth);
  }, [uid]);

  const deleteMyAccount = useCallback(async () => {
    if (!user) return;
    await deleteAccountData(user, profile);
    await deleteUser(user);
  }, [profile, user]);

  const sendMessageByFriendshipId = useCallback(
    async (friendshipId: string, text: string) => {
      if (!profile) {
        throw new Error('Please sign in to Connect first.');
      }
      const conv = conversationsById.get(friendshipId);
      if (!conv) {
        throw new Error('Conversation not ready yet. Please try again.');
      }
      const receiverUid = conv.participantA === profile.uid ? conv.participantB : conv.participantA;
      await sendVoiceConnectMessage({
        conversation: conv,
        sender: profile,
        receiverUid,
        text,
      });
    },
    [conversationsById, profile]
  );

  // Auto-dismiss notification after 25s so users have plenty of time to see & tap it
  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => {
      setNotification((curr) => (curr?.id === notification.id ? null : curr));
    }, 25000);
    return () => window.clearTimeout(timer);
  }, [notification]);

  return {
    authReady,
    user,
    profile,
    privateInfo,
    voiceProfile,
    activeFriendships,
    conversationsById,
    connectedFriends,
    incomingRequests,
    outgoingRequests,
    blockedUsers,
    totalUnreadCount,
    loadingProfile,
    authError,
    setAuthError,
    notification,
    dismissNotification: () => setNotification(null),
    pendingInvite,
    clearPendingInvite: () => setPendingInvite(null),
    sendMessageByFriendshipId,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    logout,
    deleteMyAccount,
  };
}
