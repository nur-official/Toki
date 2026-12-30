import type { Timestamp } from 'firebase/firestore';
import type { VoicePersona } from './toki';

export type VoiceConnectScreen =
  | 'home'
  | 'friends'
  | 'conversation'
  | 'settings';

export interface UserPublicProfile {
  uid: string;
  tokiId: string;
  displayName: string;
  photoUrl: string;
  presenceState: 'online' | 'offline';
  friendCount: number;
  hasCustomVoice: boolean;
  lastFriendSyncId: string;
  lastSeenAt: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  pushEnabled: boolean;
  autoPlayVoice: boolean;
  playbackSpeed: number;
  fcmToken: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface TokiIdDirectoryEntry {
  uid: string;
  tokiId: string;
  displayName: string;
  photoUrl: string;
  createdAt: Timestamp | null;
}

export interface UserBlock {
  blockerUid: string;
  blockedUid: string;
  blockedName: string;
  blockedTokiId: string;
  createdAt: Timestamp | null;
}

export interface FriendRequest {
  requestId: string;
  fromUid: string;
  fromTokiId: string;
  fromName: string;
  fromPhotoUrl: string;
  toUid: string;
  toTokiId: string;
  toName: string;
  toPhotoUrl: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Friendship {
  friendshipId: string;
  userA: string;
  userB: string;
  userATokiId: string;
  userBTokiId: string;
  userAName: string;
  userBName: string;
  userAPhotoUrl: string;
  userBPhotoUrl: string;
  status: 'active' | 'removed' | 'blocked';
  createdBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Conversation {
  conversationId: string;
  participantA: string;
  participantB: string;
  participantAName: string;
  participantBName: string;
  participantAPhotoUrl: string;
  participantBPhotoUrl: string;
  lastMessageText: string;
  lastMessageType: 'none' | 'text' | 'voice_original' | 'voice_ai' | 'voice_standard';
  lastSenderUid: string;
  lastMessageAt: Timestamp | null;
  unreadForA: number;
  unreadForB: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export type MessageType = 'text' | 'voice_original' | 'voice_ai' | 'voice_standard';
export type VoiceProvider = 'none' | 'original' | 'elevenlabs' | 'gemini_tts';

export interface VoiceConnectMessage {
  messageId: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  senderName: string;
  type: MessageType;
  text: string;
  hasAudio: boolean;
  audioUrl: string;
  audioStoragePath: string;
  audioInlineDoc: boolean;
  audioMimeType: string;
  audioDurationSec: number;
  voiceProfileRef: string;
  voiceProvider: VoiceProvider;
  status: 'sent' | 'delivered' | 'read';
  createdAt: Timestamp | null;
}

export interface VoiceProfile {
  uid: string;
  provider: 'elevenlabs' | 'standard_toki';
  providerVoiceId: string;
  voiceLabel: string;
  status: 'not_configured' | 'draft' | 'enrolled' | 'error';
  consentConfirmed: boolean;
  consentText: string;
  sampleCount: number;
  useCustomVoice: boolean;
  preferredTokiPersona: VoicePersona;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ConnectedFriendView {
  friendshipId: string;
  friendUid: string;
  tokiId: string;
  displayName: string;
  photoUrl: string;
  presenceState: 'online' | 'offline';
  unreadCount: number;
  lastMessageText: string;
  lastMessageType: Conversation['lastMessageType'];
  lastMessageAtMs: number;
}
