export interface GlobalMessageNotification {
  id: string;
  senderName: string;
  title: string;
  body: string;
  conversationId: string;
  timestampMs: number;
}

export interface VoiceConnectFriendSummary {
  friendshipId: string;
  friendUid: string;
  tokiId: string;
  displayName: string;
}

export interface ConnectVoiceBridge {
  isSignedIn: boolean;
  tokiId?: string | null;
  friends: VoiceConnectFriendSummary[];
  sendMessageToFriend: (friendshipId: string, text: string) => Promise<void>;
}
