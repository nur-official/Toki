import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, ref as storageRef } from 'firebase/storage';
import { OperationType, db, handleFirestoreError, storage } from './firebase';
import type {
  Conversation,
  FriendRequest,
  Friendship,
  TokiIdDirectoryEntry,
  UserPrivateInfo,
  UserPublicProfile,
  VoiceConnectMessage,
  VoiceProfile,
} from '../types/voiceConnect';
import type { VoicePersona } from '../types/toki';

export const MAX_FRIENDS = 3;

export function makePairId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

export function normalizeTokiId(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');
}

function generateTokiIdFromUid(uid: string): string {
  const clean = uid.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const suffix = clean.slice(0, 6).padEnd(6, 'X');
  return `TOKI-${suffix}`;
}

function sanitizeShort(input: string, maxLen: number): string {
  return input.trim().slice(0, maxLen);
}

function makeMessageId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `msg-${Date.now()}-${rand}`;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio blob'));
    reader.readAsDataURL(blob);
  });
}

export async function ensureUserProfile(
  user: User,
  defaultTokiPersona: VoicePersona = 'Zephyr'
): Promise<{
  profile: UserPublicProfile;
  privateInfo: UserPrivateInfo;
  voiceProfile: VoiceProfile;
}> {
  const userRef = doc(db, 'users', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');
  const voiceRef = doc(db, 'voice_profile', user.uid);

  const displayName = sanitizeShort(
    user.displayName || user.email?.split('@')[0] || 'Toki Friend',
    80
  );
  const photoUrl = sanitizeShort(user.photoURL || '', 600);
  const email = sanitizeShort(user.email || '', 254);

  let profileSnap;
  try {
    profileSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  let profile: UserPublicProfile;
  if (!profileSnap.exists()) {
    let tokiId = generateTokiIdFromUid(user.uid);
    const dirRefCheck = doc(db, 'toki_ids', tokiId);
    try {
      const dirCheck = await getDoc(dirRefCheck);
      if (dirCheck.exists() && dirCheck.data()?.uid !== user.uid) {
        tokiId = `TOKI-${user.uid.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6)}${Math.floor(
          Math.random() * 90 + 10
        )}`.slice(0, 16);
      }
    } catch {
      // Proceed with generated Toki ID
    }

    const batch = writeBatch(db);
    batch.set(userRef, {
      uid: user.uid,
      tokiId,
      displayName,
      photoUrl,
      presenceState: 'online',
      friendCount: 0,
      hasCustomVoice: false,
      lastFriendSyncId: '',
      lastSeenAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'toki_ids', tokiId), {
      uid: user.uid,
      tokiId,
      displayName,
      photoUrl,
      createdAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
    const createdSnap = await getDoc(userRef);
    profile = createdSnap.data() as UserPublicProfile;
  } else {
    profile = profileSnap.data() as UserPublicProfile;
    try {
      await updateDoc(userRef, {
        presenceState: 'online',
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal presence update error
    }
  }

  let privateInfo: UserPrivateInfo;
  try {
    const privSnap = await getDoc(privateRef);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid: user.uid,
        email,
        pushEnabled: true,
        autoPlayVoice: false,
        playbackSpeed: 1.0,
        fcmToken: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      privateInfo = (await getDoc(privateRef)).data() as UserPrivateInfo;
    } else {
      privateInfo = privSnap.data() as UserPrivateInfo;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/info`);
  }

  let voiceProfile: VoiceProfile;
  try {
    const vSnap = await getDoc(voiceRef);
    if (!vSnap.exists()) {
      await setDoc(voiceRef, {
        uid: user.uid,
        provider: 'standard_toki',
        providerVoiceId: '',
        voiceLabel: `${displayName}'s Voice`.slice(0, 80),
        status: 'not_configured',
        consentConfirmed: false,
        consentText: '',
        sampleCount: 0,
        useCustomVoice: false,
        preferredTokiPersona: defaultTokiPersona,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      voiceProfile = (await getDoc(voiceRef)).data() as VoiceProfile;
    } else {
      voiceProfile = vSnap.data() as VoiceProfile;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `voice_profile/${user.uid}`);
  }

  return { profile, privateInfo, voiceProfile };
}

export async function setPresenceState(uid: string, state: 'online' | 'offline'): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      presenceState: state,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore presence update error during unload
  }
}

export async function findUserByTokiId(rawTokiId: string): Promise<TokiIdDirectoryEntry | null> {
  const normalized = normalizeTokiId(rawTokiId);
  if (normalized.length < 4 || normalized.length > 24) return null;
  try {
    const snap = await getDoc(doc(db, 'toki_ids', normalized));
    if (!snap.exists()) return null;
    return snap.data() as TokiIdDirectoryEntry;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `toki_ids/${normalized}`);
  }
}

export async function sendFriendRequest(
  me: UserPublicProfile,
  target: TokiIdDirectoryEntry
): Promise<void> {
  if (me.uid === target.uid) {
    throw new Error('You cannot send a friend request to yourself.');
  }
  if (me.friendCount >= MAX_FRIENDS) {
    throw new Error('You have already reached the maximum of 3 connected friends.');
  }

  const pairId = makePairId(me.uid, target.uid);
  const friendSnap = await getDoc(doc(db, 'friendships', pairId));
  if (friendSnap.exists() && friendSnap.data()?.status === 'active') {
    throw new Error('You are already connected with this user.');
  }
  if (friendSnap.exists() && friendSnap.data()?.status === 'blocked') {
    throw new Error('Cannot send a request to this user.');
  }

  const requestId = `${me.uid}_${target.uid}`;
  const reqRef = doc(db, 'friend_requests', requestId);
  let existingReq;
  try {
    existingReq = await getDoc(reqRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `friend_requests/${requestId}`);
  }

  if (existingReq.exists()) {
    const status = existingReq.data()?.status;
    if (status === 'pending') {
      throw new Error('You already sent a pending request to this user.');
    }
    try {
      await updateDoc(reqRef, {
        status: 'pending',
        fromName: me.displayName,
        fromPhotoUrl: me.photoUrl,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `friend_requests/${requestId}`);
    }
  }

  // Also check if target already sent a pending request to me
  const reverseSnap = await getDoc(doc(db, 'friend_requests', `${target.uid}_${me.uid}`)).catch(
    () => null
  );
  if (reverseSnap?.exists() && reverseSnap.data()?.status === 'pending') {
    throw new Error('This user already sent you a friend request! Check your Pending Requests.');
  }

  try {
    await setDoc(reqRef, {
      requestId,
      fromUid: me.uid,
      fromTokiId: me.tokiId,
      fromName: me.displayName,
      fromPhotoUrl: me.photoUrl,
      toUid: target.uid,
      toTokiId: target.tokiId,
      toName: target.displayName,
      toPhotoUrl: target.photoUrl,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friend_requests/${requestId}`);
  }
}

export async function acceptFriendRequest(
  me: UserPublicProfile,
  req: FriendRequest
): Promise<string> {
  if (req.toUid !== me.uid || req.status !== 'pending') {
    throw new Error('This request cannot be accepted.');
  }
  if (me.friendCount >= MAX_FRIENDS) {
    throw new Error('You already have 3 friends connected. Remove a friend first.');
  }

  const fromUserSnap = await getDoc(doc(db, 'users', req.fromUid));
  if (!fromUserSnap.exists()) {
    throw new Error('The requesting user account no longer exists.');
  }
  const fromUser = fromUserSnap.data() as UserPublicProfile;
  if (fromUser.friendCount >= MAX_FRIENDS) {
    throw new Error(`${req.fromName} has already reached the 3-friend limit.`);
  }

  const pairId = makePairId(me.uid, req.fromUid);
  const userA = me.uid < req.fromUid ? me : fromUser;
  const userB = me.uid < req.fromUid ? fromUser : me;

  const existingFriendship = await getDoc(doc(db, 'friendships', pairId));
  const existingConv = await getDoc(doc(db, 'conversations', pairId));

  const batch = writeBatch(db);
  batch.update(doc(db, 'friend_requests', req.requestId), {
    status: 'accepted',
    updatedAt: serverTimestamp(),
  });

  if (existingFriendship.exists()) {
    batch.update(doc(db, 'friendships', pairId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'friendships', pairId), {
      friendshipId: pairId,
      userA: userA.uid,
      userB: userB.uid,
      userATokiId: userA.tokiId,
      userBTokiId: userB.tokiId,
      userAName: userA.displayName,
      userBName: userB.displayName,
      userAPhotoUrl: userA.photoUrl,
      userBPhotoUrl: userB.photoUrl,
      status: 'active',
      createdBy: me.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (!existingConv.exists()) {
    batch.set(doc(db, 'conversations', pairId), {
      conversationId: pairId,
      participantA: userA.uid,
      participantB: userB.uid,
      participantAName: userA.displayName,
      participantBName: userB.displayName,
      participantAPhotoUrl: userA.photoUrl,
      participantBPhotoUrl: userB.photoUrl,
      lastMessageText: '',
      lastMessageType: 'none',
      lastSenderUid: '',
      lastMessageAt: serverTimestamp(),
      unreadForA: 0,
      unreadForB: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'users', userA.uid), {
    friendCount: Math.min(MAX_FRIENDS, userA.friendCount + 1),
    lastFriendSyncId: pairId,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', userB.uid), {
    friendCount: Math.min(MAX_FRIENDS, userB.friendCount + 1),
    lastFriendSyncId: pairId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendships/${pairId}`);
  }

  return pairId;
}

export async function rejectOrCancelFriendRequest(
  requestId: string,
  action: 'rejected' | 'cancelled'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'friend_requests', requestId), {
      status: action,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friend_requests/${requestId}`);
  }
}

export async function removeOrBlockFriend(params: {
  meUid: string;
  friendUid: string;
  friendName: string;
  friendTokiId: string;
  friendship: Friendship;
  block: boolean;
}): Promise<void> {
  const { meUid, friendUid, friendName, friendTokiId, friendship, block } = params;
  const pairId = friendship.friendshipId;
  const [userASnap, userBSnap] = await Promise.all([
    getDoc(doc(db, 'users', friendship.userA)),
    getDoc(doc(db, 'users', friendship.userB)),
  ]);

  const batch = writeBatch(db);
  if (friendship.status === 'active') {
    batch.update(doc(db, 'friendships', pairId), {
      status: block ? 'blocked' : 'removed',
      updatedAt: serverTimestamp(),
    });
    if (userASnap.exists()) {
      const cA = Number(userASnap.data()?.friendCount || 0);
      batch.update(doc(db, 'users', friendship.userA), {
        friendCount: Math.max(0, cA - 1),
        lastFriendSyncId: pairId,
        updatedAt: serverTimestamp(),
      });
    }
    if (userBSnap.exists()) {
      const cB = Number(userBSnap.data()?.friendCount || 0);
      batch.update(doc(db, 'users', friendship.userB), {
        friendCount: Math.max(0, cB - 1),
        lastFriendSyncId: pairId,
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (block) {
    batch.set(doc(db, 'users', meUid, 'blocks', friendUid), {
      blockerUid: meUid,
      blockedUid: friendUid,
      blockedName: sanitizeShort(friendName, 80),
      blockedTokiId: sanitizeShort(friendTokiId, 24),
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `friendships/${pairId}`);
  }
}

export async function unblockUser(meUid: string, blockedUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', meUid, 'blocks', blockedUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${meUid}/blocks/${blockedUid}`);
  }
}

export async function sendVoiceConnectMessage(params: {
  conversation: Conversation;
  sender: UserPublicProfile;
  receiverUid: string;
  text: string;
}): Promise<{ messageId: string }> {
  const { conversation, sender, receiverUid, text } = params;

  const cleanText = sanitizeShort(text, 1200);
  if (!cleanText) {
    throw new Error('Please enter or dictate a message first.');
  }
  const messageId = makeMessageId();
  const convId = conversation.conversationId;

  const isSenderA = conversation.participantA === sender.uid;
  const nextUnreadForA = isSenderA
    ? conversation.unreadForA
    : Math.min(10000, conversation.unreadForA + 1);
  const nextUnreadForB = isSenderA
    ? Math.min(10000, conversation.unreadForB + 1)
    : conversation.unreadForB;

  const previewText = cleanText.slice(0, 180);

  const batch = writeBatch(db);
  batch.set(doc(db, 'conversations', convId, 'messages', messageId), {
    messageId,
    conversationId: convId,
    senderId: sender.uid,
    receiverId: receiverUid,
    senderName: sender.displayName,
    type: 'text',
    text: cleanText,
    hasAudio: false,
    audioUrl: '',
    audioStoragePath: '',
    audioInlineDoc: false,
    audioMimeType: '',
    audioDurationSec: 0,
    voiceProfileRef: '',
    voiceProvider: 'none',
    status: 'sent',
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'conversations', convId), {
    lastMessageText: previewText,
    lastMessageType: 'text',
    lastSenderUid: sender.uid,
    lastMessageAt: serverTimestamp(),
    unreadForA: nextUnreadForA,
    unreadForB: nextUnreadForB,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}/messages/${messageId}`);
  }

  return { messageId };
}

export async function markConversationRead(conv: Conversation, meUid: string): Promise<void> {
  const isA = conv.participantA === meUid;
  const currentUnread = isA ? conv.unreadForA : conv.unreadForB;
  if (currentUnread === 0) return;

  try {
    await updateDoc(doc(db, 'conversations', conv.conversationId), {
      ...(isA ? { unreadForA: 0 } : { unreadForB: 0 }),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal unread reset failure
  }
}

export async function markMessageStatusRead(
  convId: string,
  messageId: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', messageId), {
      status: 'read',
    });
  } catch {
    // Non-fatal read receipt error
  }
}

export async function clearConversationMessages(conv: Conversation): Promise<void> {
  const msgsSnap = await getDocs(
    query(collection(db, 'conversations', conv.conversationId, 'messages'), limit(200))
  );
  const batch = writeBatch(db);
  for (const d of msgsSnap.docs) {
    const data = d.data() as VoiceConnectMessage;
    if (data.audioStoragePath) {
      void deleteObject(storageRef(storage, data.audioStoragePath)).catch(() => undefined);
    }
    if (data.audioInlineDoc) {
      batch.delete(doc(db, 'conversations', conv.conversationId, 'audio', d.id));
    }
    batch.delete(d.ref);
  }
  batch.update(doc(db, 'conversations', conv.conversationId), {
    lastMessageText: '',
    lastMessageType: 'none',
    unreadForA: 0,
    unreadForB: 0,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `conversations/${conv.conversationId}/messages`);
  }
}

export async function updatePrivatePreferences(
  uid: string,
  patch: Partial<Pick<UserPrivateInfo, 'pushEnabled' | 'autoPlayVoice' | 'playbackSpeed' | 'fcmToken'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/info`);
  }
}

export async function updateTokiPlaybackPersona(
  uid: string,
  preferredTokiPersona: VoicePersona
): Promise<void> {
  try {
    await updateDoc(doc(db, 'voice_profile', uid), {
      provider: 'standard_toki',
      useCustomVoice: false,
      preferredTokiPersona,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `voice_profile/${uid}`);
  }
}

export async function deleteAccountData(
  user: User,
  profile: UserPublicProfile | null
): Promise<void> {

  // Delete outgoing/incoming friend requests & active friendships
  const [outReqs, inReqs, fsA, fsB] = await Promise.all([
    getDocs(query(collection(db, 'friend_requests'), where('fromUid', '==', user.uid), limit(50))),
    getDocs(query(collection(db, 'friend_requests'), where('toUid', '==', user.uid), limit(50))),
    getDocs(query(collection(db, 'friendships'), where('userA', '==', user.uid), limit(10))),
    getDocs(query(collection(db, 'friendships'), where('userB', '==', user.uid), limit(10))),
  ]);

  for (const fsDoc of [...fsA.docs, ...fsB.docs]) {
    const fsData = fsDoc.data() as Friendship;
    const otherUid = fsData.userA === user.uid ? fsData.userB : fsData.userA;
    if (fsData.status === 'active') {
      await removeOrBlockFriend({
        meUid: user.uid,
        friendUid: otherUid,
        friendName: fsData.userA === user.uid ? fsData.userBName : fsData.userAName,
        friendTokiId: fsData.userA === user.uid ? fsData.userBTokiId : fsData.userATokiId,
        friendship: fsData,
        block: false,
      }).catch(() => undefined);
    }
  }

  const batch = writeBatch(db);
  for (const r of [...outReqs.docs, ...inReqs.docs]) {
    batch.delete(r.ref);
  }
  batch.delete(doc(db, 'voice_profile', user.uid));
  batch.delete(doc(db, 'users', user.uid, 'private', 'info'));
  if (profile?.tokiId) {
    batch.delete(doc(db, 'toki_ids', profile.tokiId));
  }
  batch.delete(doc(db, 'users', user.uid));
  await batch.commit();
}
