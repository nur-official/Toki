import { useState } from 'react';
import { Check, Copy, MessageCircle, Mic, UserPlus } from 'lucide-react';
import type { ConnectedFriendView, UserPublicProfile } from '../../types/voiceConnect';
import { MAX_FRIENDS } from '../../lib/voiceConnectService';
import type { UiLanguage } from '../../utils/i18n';

interface VoiceConnectHomeProps {
  profile: UserPublicProfile;
  friends: ConnectedFriendView[];
  pendingIncomingCount: number;
  uiLanguage: UiLanguage;
  onOpenConversation: (friendshipId: string) => void;
  onVoiceSendToFriend: (friend: ConnectedFriendView) => void;
  onOpenAddFriends: () => void;
}

function formatShortTime(ms: number): string {
  if (!ms) return '';
  const diffMin = Math.floor((Date.now() - ms) / 60_000);
  if (diffMin < 1) return 'Now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function VoiceConnectHome({
  profile,
  friends,
  pendingIncomingCount,
  uiLanguage,
  onOpenConversation,
  onVoiceSendToFriend,
  onOpenAddFriends,
}: VoiceConnectHomeProps) {
  const [copiedId, setCopiedId] = useState(false);
  const count = friends.length;
  const atLimit = count >= MAX_FRIENDS;
  const isEn = uiLanguage === 'en';

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(profile.tokiId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Your ID Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-white truncate">
              {profile.displayName}
            </h2>
            <button
              type="button"
              onClick={() => void handleCopyId()}
              title={isEn ? 'Copy your Toki ID' : 'তোমার Toki ID কপি করো'}
              className="inline-flex items-center gap-1 rounded-lg border border-[#7C8CFF]/30 bg-[#7C8CFF]/10 px-2 py-0.5 font-mono text-xs text-[#7C8CFF] transition-colors hover:bg-[#7C8CFF]/20 cursor-pointer"
            >
              {copiedId ? (
                <Check className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{copiedId ? (isEn ? 'Copied' : 'কপি হয়েছে') : profile.tokiId}</span>
            </button>
          </div>
          <p className="mt-0.5 text-xs text-[#9AA6BE] tabular-nums">
            {isEn
              ? `${count}/${MAX_FRIENDS} friends connected`
              : `${count}/${MAX_FRIENDS} জন বন্ধু সংযুক্ত`}
            {pendingIncomingCount > 0 && (
              <>
                <span aria-hidden="true" className="mx-1.5 text-white/25">·</span>
                <span className="font-medium text-[#7C8CFF]">
                  {isEn
                    ? `${pendingIncomingCount} request${pendingIncomingCount > 1 ? 's' : ''}`
                    : `${pendingIncomingCount}টি রিকোয়েস্ট`}
                </span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddFriends}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] whitespace-nowrap cursor-pointer"
        >
          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
          {atLimit ? (isEn ? 'Friends' : 'বন্ধুরা') : isEn ? 'Add Friend' : 'বন্ধু যোগ করো'}
        </button>
      </div>

      {/* Friend List */}
      {friends.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.02] px-6 py-12 text-center">
          <MessageCircle className="h-9 w-9 text-[#7C8CFF]/80" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-white">
            {isEn ? 'No friends connected yet' : 'এখনো কোনো বন্ধু যুক্ত নেই'}
          </h3>
          <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#9AA6BE]">
            {isEn
              ? 'Add up to 3 friends with their Toki ID. Then just ask Toki to message them.'
              : 'Toki ID দিয়ে সর্বোচ্চ ৩ জন বন্ধু যোগ করো, তারপর মুখে বলেই মেসেজ পাঠাও।'}
          </p>
          <button
            type="button"
            onClick={onOpenAddFriends}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#7C8CFF] px-5 text-sm font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] cursor-pointer"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            {isEn ? 'Add a Friend' : 'বন্ধু যোগ করো'}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-white/[0.02] overflow-hidden">
            {friends.map((friend) => (
              <div
                key={friend.friendshipId}
                className="flex items-center gap-2 px-3 py-3 transition-colors hover:bg-white/[0.035]"
              >
                <button
                  type="button"
                  onClick={() => onOpenConversation(friend.friendshipId)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                >
                  <div className="relative h-12 w-12 shrink-0 rounded-full bg-[#1C2029] flex items-center justify-center overflow-hidden border border-white/10">
                    {friend.photoUrl ? (
                      <img
                        src={friend.photoUrl}
                        alt={friend.displayName}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-base font-bold text-[#7C8CFF]">
                        {friend.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span
                      aria-label={friend.presenceState === 'online' ? 'Online' : 'Offline'}
                      className={`absolute bottom-0.5 right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0D111C] ${
                        friend.presenceState === 'online' ? 'bg-[#7C8CFF]' : 'bg-[#64748B]'
                      }`}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-white">
                        {friend.displayName}
                      </span>
                      <span className="shrink-0 text-[11px] text-[#9AA6BE] tabular-nums">
                        {formatShortTime(friend.lastMessageAtMs)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-[#9AA6BE]">
                        {friend.lastMessageText || (isEn ? 'Tap to chat' : 'চ্যাট করতে চাপো')}
                      </p>
                      {friend.unreadCount > 0 && (
                        <span className="shrink-0 inline-flex min-w-[20px] items-center justify-center rounded-md bg-[#7C8CFF] px-1.5 py-0.5 text-[11px] font-bold text-[#FFFFFF] tabular-nums">
                          {friend.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onVoiceSendToFriend(friend)}
                  aria-label={
                    isEn
                      ? `Send voice message to ${friend.displayName}`
                      : `${friend.displayName}-কে ভয়েস মেসেজ পাঠাও`
                  }
                  title={
                    isEn
                      ? `Speak a message to ${friend.displayName}`
                      : `${friend.displayName}-কে মুখে বলে মেসেজ পাঠাও`
                  }
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7C8CFF]/35 bg-[#7C8CFF]/10 text-[#7C8CFF] transition-colors hover:bg-[#7C8CFF] hover:text-[#FFFFFF] cursor-pointer"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          <p className="text-center text-xs text-[#9AA6BE]">
            {isEn
              ? `Voice tip: Say "Send a message to ${friends[0].displayName.split(' ')[0]}"`
              : `টিপস: বলো "${friends[0].displayName.split(' ')[0]}-কে মেসেজ পাঠাও"`}
          </p>
        </div>
      )}
    </div>
  );
}
