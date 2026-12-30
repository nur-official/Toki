import { useEffect, useState, type FormEvent } from 'react';
import { Lock, Settings, UserPlus, Users } from 'lucide-react';
import { useVoiceConnect } from '../../hooks/useVoiceConnect';
import type {
  ConnectVoiceBridge,
  GlobalMessageNotification,
  VoiceConnectFriendSummary,
} from '../../types/connectBridge';
import type { VoicePersona } from '../../types/toki';
import type { VoiceConnectScreen } from '../../types/voiceConnect';
import type { UiLanguage } from '../../utils/i18n';
import { AddFriendsScreen } from './AddFriendsScreen';
import { ConversationScreen } from './ConversationScreen';
import { VoiceConnectHome } from './VoiceConnectHome';
import { VoiceConnectSettingsScreen } from './VoiceConnectSettingsScreen';

export interface OpenConversationRequest {
  conversationId: string;
  triggerId: string;
  speakLatest: boolean;
}

interface VoiceConnectViewProps {
  visible: boolean;
  uiLanguage: UiLanguage;
  initialInviteCode?: string | null;
  defaultVoicePersona: VoicePersona;
  preferBrowserTts: boolean;
  isAssistantBusy: boolean;
  isAssistantMuted: boolean;
  isAssistantVolume?: number;
  openConversationRequest?: OpenConversationRequest | null;
  requestedSubtab?: { tab: 'home' | 'friends' | 'settings'; triggerId: number } | null;
  onClearSubtabRequest?: () => void;
  onClearOpenRequest?: () => void;
  onUnreadChange?: (count: number) => void;
  onNotificationChange?: (notif: GlobalMessageNotification | null) => void;
  onBridgeChange?: (bridge: ConnectVoiceBridge) => void;
  onVoiceSendToFriend?: (friend: VoiceConnectFriendSummary) => void;
}

export function VoiceConnectView({
  visible,
  uiLanguage,
  initialInviteCode,
  defaultVoicePersona,
  preferBrowserTts,
  isAssistantBusy,
  isAssistantMuted,
  isAssistantVolume = 1,
  openConversationRequest,
  requestedSubtab,
  onClearSubtabRequest,
  onClearOpenRequest,
  onUnreadChange,
  onNotificationChange,
  onBridgeChange,
  onVoiceSendToFriend,
}: VoiceConnectViewProps) {
  const vc = useVoiceConnect(initialInviteCode, defaultVoicePersona);
  const [screen, setScreen] = useState<VoiceConnectScreen>(
    initialInviteCode ? 'friends' : 'home'
  );
  const [activeFriendshipId, setActiveFriendshipId] = useState<string | null>(null);
  const [speakLatestTrigger, setSpeakLatestTrigger] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'google' | 'email-in' | 'email-up'>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const isEn = uiLanguage === 'en';

  useEffect(() => {
    onUnreadChange?.(vc.totalUnreadCount);
  }, [onUnreadChange, vc.totalUnreadCount]);

  useEffect(() => {
    onNotificationChange?.(vc.notification);
  }, [onNotificationChange, vc.notification]);

  useEffect(() => {
    onBridgeChange?.({
      isSignedIn: Boolean(vc.user && vc.profile),
      tokiId: vc.profile?.tokiId ?? null,
      friends: vc.connectedFriends.map((f) => ({
        friendshipId: f.friendshipId,
        friendUid: f.friendUid,
        tokiId: f.tokiId,
        displayName: f.displayName,
      })),
      sendMessageToFriend: vc.sendMessageByFriendshipId,
    });
  }, [onBridgeChange, vc.connectedFriends, vc.profile, vc.sendMessageByFriendshipId, vc.user]);

  useEffect(() => {
    if (!requestedSubtab) return;
    setScreen(requestedSubtab.tab);
    onClearSubtabRequest?.();
  }, [onClearSubtabRequest, requestedSubtab]);

  useEffect(() => {
    if (initialInviteCode) {
      setScreen('friends');
    }
  }, [initialInviteCode]);

  useEffect(() => {
    if (!openConversationRequest) return;
    setActiveFriendshipId(openConversationRequest.conversationId);
    setScreen('conversation');
    if (openConversationRequest.speakLatest) {
      setSpeakLatestTrigger(openConversationRequest.triggerId);
      vc.dismissNotification();
    } else {
      setSpeakLatestTrigger(null);
    }
    onClearOpenRequest?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openConversationRequest?.triggerId, onClearOpenRequest]);

  // Stay mounted silently in background when hidden so notifications & voice sending work everywhere
  if (!visible) {
    return null;
  }

  const handleOpenConversation = (friendshipId: string) => {
    setActiveFriendshipId(friendshipId);
    setSpeakLatestTrigger(null);
    setScreen('conversation');
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setAuthBusy(true);
    try {
      if (authMode === 'email-up') {
        await vc.signUpWithEmail(fullName, email, password);
      } else {
        await vc.signInWithEmail(email, password);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  if (!vc.authReady || vc.loadingProfile) {
    return (
      <div className="glass-panel flex min-h-[380px] items-center justify-center rounded-3xl p-8 text-sm text-[#9AA6BE]">
        {isEn ? 'Loading Connect…' : 'Connect লোড হচ্ছে…'}
      </div>
    );
  }

  // Sign-In Gate
  if (!vc.user || !vc.profile) {
    return (
      <div className="glass-panel mx-auto max-w-md rounded-3xl p-6 sm:p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#7C8CFF]/12 text-[#7C8CFF] border border-[#7C8CFF]/25">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-2xl font-bold text-white">
          {isEn ? 'Toki Connect' : 'Toki Connect'}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#9AA6BE]">
          {isEn
            ? 'Connect with up to 3 friends. Send chats by voice and Toki will read incoming messages aloud.'
            : 'সর্বোচ্চ ৩ জন বন্ধুর সাথে যুক্ত হও। মুখে বলেই মেসেজ পাঠাও, আর Toki পড়ে শোনাবে।'}
        </p>

        {vc.authError && (
          <p className="mt-4 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-2.5 text-xs text-rose-100 text-left">
            {vc.authError}
          </p>
        )}

        <div className="mt-6 space-y-3">
          <button
            type="button"
            onClick={() => void vc.signInWithGoogle()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#7C8CFF] px-5 text-sm font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] cursor-pointer"
          >
            {isEn ? 'Continue with Google' : 'Google দিয়ে চালিয়ে যাও'}
          </button>

          <div className="flex items-center gap-3 py-1 text-[11px] text-[#9AA6BE]">
            <span className="h-px flex-1 bg-white/10" />
            <span>{isEn ? 'or email' : 'অথবা ইমেইল'}</span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          {authMode === 'google' ? (
            <div className="flex justify-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => {
                  vc.setAuthError(null);
                  setAuthMode('email-in');
                }}
                className="text-white/80 underline-offset-4 hover:text-[#7C8CFF] hover:underline cursor-pointer"
              >
                {isEn ? 'Sign in' : 'সাইন ইন'}
              </button>
              <button
                type="button"
                onClick={() => {
                  vc.setAuthError(null);
                  setAuthMode('email-up');
                }}
                className="text-white/80 underline-offset-4 hover:text-[#7C8CFF] hover:underline cursor-pointer"
              >
                {isEn ? 'Create account' : 'নতুন অ্যাকাউন্ট'}
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-2.5 text-left">
              {authMode === 'email-up' && (
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={isEn ? 'Your name' : 'তোমার নাম'}
                  required
                  className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#090D18] px-3.5 text-sm text-white placeholder:text-[#9AA6BE]/65 focus:border-[#7C8CFF]/60 focus:outline-none"
                />
              )}
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isEn ? 'Email address' : 'ইমেইল ঠিকানা'}
                required
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#090D18] px-3.5 text-sm text-white placeholder:text-[#9AA6BE]/65 focus:border-[#7C8CFF]/60 focus:outline-none"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isEn ? 'Password' : 'পাসওয়ার্ড'}
                minLength={6}
                required
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#090D18] px-3.5 text-sm text-white placeholder:text-[#9AA6BE]/65 focus:border-[#7C8CFF]/60 focus:outline-none"
              />
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-xl border border-[#7C8CFF]/45 bg-[#7C8CFF]/12 text-xs font-semibold text-[#7C8CFF] hover:bg-[#7C8CFF]/20 cursor-pointer"
                >
                  {authBusy
                    ? '…'
                    : authMode === 'email-up'
                      ? isEn
                        ? 'Create Account'
                        : 'অ্যাকাউন্ট খোলো'
                      : isEn
                        ? 'Sign In'
                        : 'সাইন ইন'}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('google')}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-white/12 px-3 text-xs text-[#9AA6BE] hover:text-white cursor-pointer"
                >
                  {isEn ? 'Back' : 'ফিরে যাও'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  const activeFriendship = activeFriendshipId
    ? vc.activeFriendships.find((f) => f.friendshipId === activeFriendshipId)
    : undefined;
  const activeConversation = activeFriendshipId
    ? vc.conversationsById.get(activeFriendshipId)
    : undefined;
  const activeFriendMeta = activeFriendshipId
    ? vc.connectedFriends.find((f) => f.friendshipId === activeFriendshipId)
    : undefined;

  return (
    <div className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
      {/* Clean 3-tab Connect Navigation */}
      <nav
        aria-label="Connect navigation"
        className="flex items-center gap-1.5 overflow-x-auto border-b border-white/[0.08] pb-3"
      >
        {[
          {
            id: 'home' as const,
            label: isEn ? 'Chats' : 'চ্যাট',
            Icon: Users,
            badge: vc.totalUnreadCount,
          },
          {
            id: 'friends' as const,
            label: isEn ? 'Friends' : 'বন্ধু',
            Icon: UserPlus,
            badge: vc.incomingRequests.length,
          },
          {
            id: 'settings' as const,
            label: isEn ? 'Settings' : 'সেটিংস',
            Icon: Settings,
            badge: 0,
          },
        ].map(({ id, label, Icon, badge }) => {
          const active = screen === id || (screen === 'conversation' && id === 'home');
          return (
            <button
              key={id}
              type="button"
              onClick={() => setScreen(id)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#7C8CFF] font-semibold text-[#FFFFFF]'
                  : 'text-[#9AA6BE] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
              {badge > 0 && (
                <span
                  className={`ml-0.5 inline-flex min-w-[18px] items-center justify-center rounded px-1 text-[10px] font-bold tabular-nums ${
                    active ? 'bg-[#06070B] text-[#7C8CFF]' : 'bg-[#7C8CFF] text-[#FFFFFF]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Active Screen */}
      {screen === 'conversation' && activeFriendship && activeConversation ? (
        <ConversationScreen
          me={vc.profile}
          privateInfo={vc.privateInfo}
          receiverVoicePersona={vc.voiceProfile?.preferredTokiPersona ?? defaultVoicePersona}
          receiverPreferBrowserTts={preferBrowserTts}
          isAssistantBusy={isAssistantBusy}
          isAssistantMuted={isAssistantMuted}
          isAssistantVolume={isAssistantVolume}
          friendship={activeFriendship}
          conversation={activeConversation}
          friendPresence={activeFriendMeta?.presenceState ?? 'offline'}
          uiLanguage={uiLanguage}
          speakLatestTrigger={speakLatestTrigger}
          onBack={() => {
            setSpeakLatestTrigger(null);
            setScreen('home');
          }}
        />
      ) : screen === 'friends' ? (
        <AddFriendsScreen
          profile={vc.profile}
          connectedFriends={vc.connectedFriends}
          incomingRequests={vc.incomingRequests}
          outgoingRequests={vc.outgoingRequests}
          initialSearchCode={vc.pendingInvite}
          onClearInitialCode={vc.clearPendingInvite}
          onOpenConversation={handleOpenConversation}
        />
      ) : screen === 'settings' ? (
        <VoiceConnectSettingsScreen
          profile={vc.profile}
          privateInfo={vc.privateInfo}
          voiceProfile={vc.voiceProfile}
          defaultVoicePersona={defaultVoicePersona}
          blockedUsers={vc.blockedUsers}
          conversations={Array.from(vc.conversationsById.values())}
          onSignOut={vc.logout}
          onDeleteAccount={vc.deleteMyAccount}
        />
      ) : (
        <VoiceConnectHome
          profile={vc.profile}
          friends={vc.connectedFriends}
          pendingIncomingCount={vc.incomingRequests.length}
          uiLanguage={uiLanguage}
          onOpenConversation={handleOpenConversation}
          onVoiceSendToFriend={(friend) =>
            onVoiceSendToFriend?.({
              friendshipId: friend.friendshipId,
              friendUid: friend.friendUid,
              tokiId: friend.tokiId,
              displayName: friend.displayName,
            })
          }
          onOpenAddFriends={() => setScreen('friends')}
        />
      )}
    </div>
  );
}
