import { useState } from 'react';
import { Bell, LogOut, ShieldCheck, Trash2, UserCheck, Volume2 } from 'lucide-react';
import {
  clearConversationMessages,
  unblockUser,
  updatePrivatePreferences,
  updateTokiPlaybackPersona,
} from '../../lib/voiceConnectService';
import { playMessageNotificationChime } from '../../utils/audio';
import type { VoicePersona } from '../../types/toki';
import type {
  Conversation,
  UserBlock,
  UserPrivateInfo,
  UserPublicProfile,
  VoiceProfile,
} from '../../types/voiceConnect';

const TOKI_PERSONAS: Array<{ id: VoicePersona; note: string }> = [
  { id: 'Zephyr', note: 'Warm & smooth' },
  { id: 'Kore', note: 'Clear & lively' },
  { id: 'Puck', note: 'Playful & quick' },
  { id: 'Charon', note: 'Calm news style' },
  { id: 'Fenrir', note: 'Deep & steady' },
];

interface VoiceConnectSettingsScreenProps {
  profile: UserPublicProfile;
  privateInfo: UserPrivateInfo | null;
  voiceProfile: VoiceProfile | null;
  defaultVoicePersona: VoicePersona;
  blockedUsers: UserBlock[];
  conversations: Conversation[];
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function VoiceConnectSettingsScreen({
  profile,
  privateInfo,
  voiceProfile,
  defaultVoicePersona,
  blockedUsers,
  conversations,
  onSignOut,
  onDeleteAccount,
}: VoiceConnectSettingsScreenProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

  const pushEnabled = privateInfo?.pushEnabled ?? true;
  const autoReadMessages = privateInfo?.autoPlayVoice ?? false;
  const playbackSpeed = privateInfo?.playbackSpeed ?? 1.0;
  const activePersona: VoicePersona = voiceProfile?.preferredTokiPersona ?? defaultVoicePersona;

  const handleTogglePush = async () => {
    const next = !pushEnabled;
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission().catch(() => undefined);
    }
    try {
      await updatePrivatePreferences(profile.uid, { pushEnabled: next });
    } catch {
      setNotice({ kind: 'err', text: 'Could not update notification preference.' });
    }
  };

  const handleToggleAutoRead = async () => {
    try {
      await updatePrivatePreferences(profile.uid, { autoPlayVoice: !autoReadMessages });
    } catch {
      setNotice({ kind: 'err', text: 'Could not update auto-read preference.' });
    }
  };

  const handleSpeedChange = async (speed: number) => {
    try {
      await updatePrivatePreferences(profile.uid, { playbackSpeed: speed });
    } catch {
      setNotice({ kind: 'err', text: 'Could not save playback speed.' });
    }
  };

  const handlePersonaChange = async (persona: VoicePersona) => {
    try {
      await updateTokiPlaybackPersona(profile.uid, persona);
      setNotice({
        kind: 'ok',
        text: `Messages will be read in the ${persona} voice.`,
      });
    } catch {
      setNotice({ kind: 'err', text: 'Could not update playback voice.' });
    }
  };

  const handleClearAllChats = async () => {
    setBusy('chats');
    setNotice(null);
    try {
      for (const conv of conversations) {
        await clearConversationMessages(conv);
      }
      setNotice({ kind: 'ok', text: 'Chat history cleared.' });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to clear chats.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleUnblock = async (blockedUid: string) => {
    setBusy(blockedUid);
    try {
      await unblockUser(profile.uid, blockedUid);
      setNotice({ kind: 'ok', text: 'User unblocked.' });
    } catch {
      setNotice({ kind: 'err', text: 'Could not unblock user.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteAccount = async () => {
    setBusy('delete');
    setNotice(null);
    try {
      await onDeleteAccount();
    } catch (err) {
      setNotice({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Please sign in again before deleting your account.',
      });
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {notice && (
        <p
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            notice.kind === 'ok'
              ? 'border-[#7C8CFF]/35 bg-[#7C8CFF]/10 text-[#CCFBF1]'
              : 'border-rose-500/35 bg-rose-950/35 text-rose-100'
          }`}
        >
          {notice.text}
        </p>
      )}

      {/* Notifications + Sound Test */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#7C8CFF]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-white">Notifications</h3>
          </div>
          <button
            type="button"
            onClick={playMessageNotificationChime}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-[#7C8CFF]/35 bg-[#7C8CFF]/10 px-3 text-xs font-medium text-[#7C8CFF] hover:bg-[#7C8CFF]/20 cursor-pointer"
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            Test Sound
          </button>
        </div>

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-sm text-white/90">Popup & sound alerts</div>
            <div className="text-xs text-[#9AA6BE]">
              Play a chime and show a popup when a new message arrives
            </div>
          </div>
          <input
            type="checkbox"
            checked={pushEnabled}
            onChange={() => void handleTogglePush()}
            className="h-5 w-5 accent-[#7C8CFF]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 border-t border-white/[0.07] pt-3 cursor-pointer">
          <div>
            <div className="text-sm text-white/90">Auto-read inside chat</div>
            <div className="text-xs text-[#9AA6BE]">
              Toki automatically reads new messages aloud when you open a chat
            </div>
          </div>
          <input
            type="checkbox"
            checked={autoReadMessages}
            onChange={() => void handleToggleAutoRead()}
            className="h-5 w-5 accent-[#7C8CFF]"
          />
        </label>
      </section>

      {/* Voice */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[#7C8CFF]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-white">Message Voice</h3>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TOKI_PERSONAS.map((p) => {
            const active = activePersona === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => void handlePersonaChange(p.id)}
                className={`rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#7C8CFF]/60 bg-[#7C8CFF]/[0.1] text-white'
                    : 'border-white/[0.08] bg-white/[0.02] text-white/80 hover:border-white/20'
                }`}
              >
                <div className="text-sm font-medium">{p.id}</div>
                <div className="text-[11px] text-[#9AA6BE]">{p.note}</div>
              </button>
            );
          })}
        </div>

        <div className="pt-1">
          <div className="flex items-center justify-between text-xs text-[#9AA6BE]">
            <span>Speed</span>
            <span className="font-mono text-[#7C8CFF] tabular-nums">{playbackSpeed.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min="0.75"
            max="1.5"
            step="0.05"
            value={playbackSpeed}
            onChange={(e) => void handleSpeedChange(Number(e.target.value))}
            className="mt-1.5 w-full accent-[#7C8CFF]"
          />
        </div>
      </section>

      {/* Blocked Users */}
      {blockedUsers.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#7C8CFF]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-white">
              Blocked ({blockedUsers.length})
            </h3>
          </div>
          <div className="space-y-2">
            {blockedUsers.map((b) => (
              <div
                key={b.blockedUid}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090D18] px-3.5 py-2.5"
              >
                <div>
                  <p className="text-sm font-medium text-white">{b.blockedName || 'User'}</p>
                  <p className="font-mono text-[11px] text-[#9AA6BE]">{b.blockedTokiId}</p>
                </div>
                <button
                  type="button"
                  disabled={busy === b.blockedUid}
                  onClick={() => void handleUnblock(b.blockedUid)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-white/15 px-3 text-xs text-white/85 hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] cursor-pointer"
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Unblock
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Account Controls */}
      <section className="space-y-3 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy === 'chats' || conversations.length === 0}
            onClick={() => void handleClearAllChats()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/12 px-3.5 text-xs font-medium text-white/85 hover:border-white/30 disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {busy === 'chats' ? 'Clearing…' : 'Clear Chats'}
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/12 px-3.5 text-xs font-medium text-white/85 hover:border-white/30 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>

        <div className="border-t border-white/[0.08] pt-3">
          {!confirmDeleteAccount ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteAccount(true)}
              className="text-xs font-medium text-rose-300 hover:text-rose-200 cursor-pointer"
            >
              Delete account…
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs text-rose-200">Delete your Connect profile?</span>
              <button
                type="button"
                disabled={busy === 'delete'}
                onClick={() => void handleDeleteAccount()}
                className="inline-flex min-h-[36px] items-center rounded-xl bg-rose-500 px-3 text-xs font-semibold text-white hover:bg-rose-400 cursor-pointer"
              >
                {busy === 'delete' ? 'Deleting…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteAccount(false)}
                className="inline-flex min-h-[36px] items-center rounded-xl border border-white/15 px-3 text-xs text-white/80 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
