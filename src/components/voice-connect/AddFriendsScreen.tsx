import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Search, Send, Share2, UserCheck, UserMinus, X } from 'lucide-react';
import {
  MAX_FRIENDS,
  acceptFriendRequest,
  findUserByTokiId,
  rejectOrCancelFriendRequest,
  sendFriendRequest,
} from '../../lib/voiceConnectService';
import type {
  ConnectedFriendView,
  FriendRequest,
  TokiIdDirectoryEntry,
  UserPublicProfile,
} from '../../types/voiceConnect';

interface AddFriendsScreenProps {
  profile: UserPublicProfile;
  connectedFriends: ConnectedFriendView[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  initialSearchCode?: string | null;
  onClearInitialCode?: () => void;
  onOpenConversation: (friendshipId: string) => void;
}

export function AddFriendsScreen({
  profile,
  connectedFriends,
  incomingRequests,
  outgoingRequests,
  initialSearchCode,
  onClearInitialCode,
  onOpenConversation,
}: AddFriendsScreenProps) {
  const [queryId, setQueryId] = useState(initialSearchCode || '');
  const [searching, setSearching] = useState(false);
  const [foundUser, setFoundUser] = useState<TokiIdDirectoryEntry | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'id' | 'link' | null>(null);

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?invite=${encodeURIComponent(profile.tokiId)}`
      : '';

  useEffect(() => {
    if (initialSearchCode) {
      setQueryId(initialSearchCode);
      onClearInitialCode?.();
    }
  }, [initialSearchCode, onClearInitialCode]);

  const handleCopy = async (kind: 'id' | 'link', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey((prev) => (prev === kind ? null : prev)), 1600);
    } catch {
      setFeedback({ kind: 'err', text: 'Clipboard access blocked. Please copy manually.' });
    }
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = queryId.trim();
    if (!cleaned) return;
    setSearching(true);
    setFeedback(null);
    setFoundUser(null);
    try {
      const result = await findUserByTokiId(cleaned);
      if (!result) {
        setFeedback({ kind: 'err', text: 'No Toki user found with that exact Toki ID.' });
      } else {
        setFoundUser(result);
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Search failed. Please try again.',
      });
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async () => {
    if (!foundUser) return;
    setBusyId('send');
    setFeedback(null);
    try {
      await sendFriendRequest(profile, foundUser);
      setFeedback({ kind: 'ok', text: `Friend request sent to ${foundUser.displayName}.` });
      setFoundUser(null);
      setQueryId('');
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not send request.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (req: FriendRequest) => {
    setBusyId(req.requestId);
    setFeedback(null);
    try {
      const convId = await acceptFriendRequest(profile, req);
      setFeedback({ kind: 'ok', text: `You are now connected with ${req.fromName}!` });
      onOpenConversation(convId);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Could not accept request.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectOrCancel = async (req: FriendRequest, action: 'rejected' | 'cancelled') => {
    setBusyId(req.requestId);
    setFeedback(null);
    try {
      await rejectOrCancelFriendRequest(req.requestId, action);
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Share Your Toki ID & Invite Link */}
      <section className="rounded-2xl border border-[#7C8CFF]/25 bg-[#7C8CFF]/[0.05] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#9AA6BE]">Your unique Toki ID</p>
            <p className="mt-0.5 font-mono text-lg font-bold tracking-wider text-[#7C8CFF]">
              {profile.tokiId}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('id', profile.tokiId)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 text-xs font-medium text-white transition-colors hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] cursor-pointer"
            >
              {copiedKey === 'id' ? (
                <Check className="h-3.5 w-3.5 text-[#7C8CFF]" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedKey === 'id' ? 'Copied ID' : 'Copy ID'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('link', inviteUrl)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] cursor-pointer"
            >
              {copiedKey === 'link' ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedKey === 'link' ? 'Link Copied' : 'Share Invite Link'}
            </button>
          </div>
        </div>
        <p className="mt-2 text-xs text-[#9AA6BE] tabular-nums">
          Friend limit: {connectedFriends.length}/{MAX_FRIENDS} accepted friends.
        </p>
      </section>

      {/* Search by Toki ID */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-white">Search by Toki ID</h3>
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9AA6BE]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={queryId}
              onChange={(e) => setQueryId(e.target.value.toUpperCase())}
              placeholder="e.g. TOKI-ABC123"
              aria-label="Search by Toki ID"
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#090D18] pl-9 pr-3 font-mono text-sm text-white placeholder:font-sans placeholder:text-[#9AA6BE]/65 focus:border-[#7C8CFF]/60 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !queryId.trim()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-white/[0.08] px-4 text-sm font-medium text-white transition-colors hover:bg-white/[0.14] disabled:opacity-40 cursor-pointer"
          >
            {searching ? 'Searching…' : 'Find'}
          </button>
        </form>

        {feedback && (
          <p
            role="status"
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              feedback.kind === 'ok'
                ? 'border-[#7C8CFF]/35 bg-[#7C8CFF]/10 text-[#CCFBF1]'
                : 'border-rose-500/35 bg-rose-950/35 text-rose-100'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {foundUser && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{foundUser.displayName}</p>
              <p className="font-mono text-xs text-[#7C8CFF]">{foundUser.tokiId}</p>
            </div>
            <button
              type="button"
              disabled={busyId === 'send' || connectedFriends.length >= MAX_FRIENDS}
              onClick={() => void handleSendRequest()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:bg-[#A78BFA] disabled:opacity-40 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {busyId === 'send' ? 'Sending…' : 'Send Request'}
            </button>
          </div>
        )}
      </section>

      {/* Incoming Pending Requests */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-white">
          Incoming Requests ({incomingRequests.length})
        </h3>
        {incomingRequests.length === 0 ? (
          <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs text-[#9AA6BE]">
            No pending friend requests right now.
          </p>
        ) : (
          <div className="space-y-2.5">
            {incomingRequests.map((req) => (
              <div
                key={req.requestId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{req.fromName}</p>
                  <p className="font-mono text-[11px] text-[#9AA6BE]">{req.fromTokiId}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === req.requestId || connectedFriends.length >= MAX_FRIENDS}
                    onClick={() => void handleAccept(req)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-3 text-xs font-semibold text-[#FFFFFF] hover:bg-[#A78BFA] disabled:opacity-40 cursor-pointer"
                  >
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.requestId}
                    onClick={() => void handleRejectOrCancel(req, 'rejected')}
                    aria-label="Reject request"
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-white/80 hover:border-rose-400/50 hover:text-rose-200 cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Outgoing Requests */}
      {outgoingRequests.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Sent Requests ({outgoingRequests.length})
          </h3>
          <div className="space-y-2">
            {outgoingRequests.map((req) => (
              <div
                key={req.requestId}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{req.toName}</p>
                  <p className="font-mono text-[11px] text-[#9AA6BE]">{req.toTokiId} · Pending</p>
                </div>
                <button
                  type="button"
                  disabled={busyId === req.requestId}
                  onClick={() => void handleRejectOrCancel(req, 'cancelled')}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/10 px-3 text-xs text-[#9AA6BE] hover:border-white/25 hover:text-white cursor-pointer"
                >
                  <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
