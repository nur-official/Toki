import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Link2,
  Lock,
  MessageSquare,
  Music,
  Power,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Volume2,
} from 'lucide-react';
import type { WhatsAppLogRecord, WhatsAppPermissionsState, WhatsAppServerStatus } from '../lib/whatsappService';
import type { UiLanguage } from '../utils/i18n';

interface WhatsAppHubProps {
  uiLanguage: UiLanguage;
  signedIn: boolean;
  authReady: boolean;
  loading: boolean;
  bridgeConnected: boolean;
  serverStatus: WhatsAppServerStatus | null;
  linkedPhoneMasked: string | null;
  isLinked: boolean;
  permissions: WhatsAppPermissionsState;
  logs: WhatsAppLogRecord[];
  pendingCode: string | null;
  pendingCodeExpiresAt: number | null;
  waDeepLink: string | null;
  error: string | null;
  onSignIn: () => Promise<void>;
  onRefreshStatus: () => Promise<void>;
  onGenerateCode: () => Promise<unknown>;
  onLinkPhone: (phone: string) => Promise<void>;
  onUnlink: () => Promise<void>;
  onUpdatePermissions: (next: WhatsAppPermissionsState) => Promise<void>;
  onSendCommand: (text: string) => Promise<{ kind: string; reply: string; deliveredToDevice: boolean }>;
  onClearLogs: () => Promise<void>;
  onBackToVoice: () => void;
}

const QUICK_COMMANDS = [
  'play Shape of You',
  'pause music',
  'volume 70',
  'next song',
  'read news',
  'status',
  'sleep',
  'wake',
  'tell me a joke',
];

export function WhatsAppHub({
  uiLanguage,
  signedIn,
  authReady,
  loading,
  bridgeConnected,
  serverStatus,
  linkedPhoneMasked,
  isLinked,
  permissions,
  logs,
  pendingCode,
  pendingCodeExpiresAt,
  waDeepLink,
  error,
  onSignIn,
  onRefreshStatus,
  onGenerateCode,
  onLinkPhone,
  onUnlink,
  onUpdatePermissions,
  onSendCommand,
  onClearLogs,
  onBackToVoice,
}: WhatsAppHubProps) {
  const isBn = uiLanguage === 'bn';
  const [phoneInput, setPhoneInput] = useState('');
  const [commandInput, setCommandInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingCodeExpiresAt) return;
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [pendingCodeExpiresAt]);

  const remainingSec = pendingCodeExpiresAt
    ? Math.max(0, Math.floor((pendingCodeExpiresAt - nowMs) / 1000))
    : 0;
  const remainingMinLabel = `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, '0')}`;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard may be restricted in some iframes
    }
  };

  const handleGenerate = async () => {
    setBusy('code');
    setLocalNotice(null);
    try {
      await onGenerateCode();
    } catch {
      // Error surfaced via hook
    } finally {
      setBusy(null);
    }
  };

  const handleManualLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!phoneInput.trim()) return;
    setBusy('link');
    setLocalNotice(null);
    try {
      await onLinkPhone(phoneInput.trim());
      setPhoneInput('');
      setLocalNotice(
        isBn
          ? 'আপনার WhatsApp নম্বর সফলভাবে যুক্ত হয়েছে।'
          : 'Your WhatsApp number is linked to Toki.'
      );
    } catch {
      // Error surfaced via hook
    } finally {
      setBusy(null);
    }
  };

  const handleUnlink = async () => {
    setBusy('unlink');
    setLocalNotice(null);
    try {
      await onUnlink();
      setLocalNotice(isBn ? 'WhatsApp ডিসকানেক্ট করা হয়েছে।' : 'WhatsApp disconnected.');
    } catch {
      // Error surfaced via hook
    } finally {
      setBusy(null);
    }
  };

  const runCommand = async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    setBusy('cmd');
    setLocalNotice(null);
    try {
      await onSendCommand(clean);
      setCommandInput('');
    } catch {
      // Error surfaced via hook
    } finally {
      setBusy(null);
    }
  };

  const metaReady = Boolean(serverStatus?.metaConfigured);
  const webhookReady = Boolean(serverStatus?.webhookReady);
  const webhookUrl = serverStatus?.webhookUrl || `${window.location.origin}/api/whatsapp/webhook`;

  if (!authReady || loading) {
    return (
      <div className="glass-panel flex min-h-[340px] items-center justify-center rounded-3xl p-8 text-sm text-[#9AA6BE]">
        {isBn ? 'WhatsApp কন্ট্রোল লোড হচ্ছে…' : 'Loading WhatsApp Remote…'}
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="glass-panel mx-auto max-w-md rounded-3xl p-6 sm:p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#25D366]/35 bg-[#25D366]/12 text-[#25D366]">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 font-display text-2xl font-bold text-white">
          {isBn ? 'WhatsApp রিমোট কন্ট্রোল' : 'WhatsApp Remote Control'}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#9AA6BE]">
          {isBn
            ? 'আপনার WhatsApp যুক্ত করুন — সরাসরি WhatsApp চ্যাট থেকেই Toki-র মিউজিক, ভলিউম, খবর, ঘুম/জাগা ও AI চ্যাট নিয়ন্ত্রণ করতে পারবেন।'
            : 'Link your WhatsApp number to control Toki music, volume, news, sleep/wake, and chat with Toki directly from WhatsApp.'}
        </p>
        {error && (
          <p className="mt-4 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3.5 py-2 text-xs text-rose-100">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void onSignIn()}
          className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-5 text-sm font-semibold text-[#05140A] transition-opacity hover:opacity-90 cursor-pointer"
        >
          <Link2 className="h-4 w-4" aria-hidden="true" />
          {isBn ? 'Google দিয়ে সাইন ইন করুন' : 'Sign in with Google'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-[0.02em] text-[#25D366]">
            {isBn ? 'রিমোট কন্ট্রোল ও চ্যাট ব্রিজ' : 'Remote Control & Chat Bridge'}
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
            {isBn ? 'Toki ' : 'Toki '}
            <span className="text-[#25D366]">WhatsApp</span>
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefreshStatus()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-white/85 hover:border-white/25 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isBn ? 'রিফ্রেশ' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={onBackToVoice}
            className="inline-flex min-h-[40px] items-center rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-xs font-medium text-white/85 hover:border-[#7C8CFF]/45 hover:text-[#7C8CFF] cursor-pointer"
          >
            {isBn ? 'ভয়েসে ফিরো' : 'Back to Voice'}
          </button>
        </div>
      </div>

      {/* Status strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D111C]/80 px-4 py-3">
          <div className="text-[11px] text-[#9AA6BE]">{isBn ? 'অ্যাপ ব্রিজ' : 'Live Device Bridge'}</div>
          <div className="mt-1 flex items-center gap-2 text-sm font-semibold text-white">
            <span
              className={`h-2 w-2 rounded-full ${bridgeConnected ? 'bg-[#25D366]' : 'bg-amber-400'}`}
              aria-hidden="true"
            />
            {bridgeConnected ? (isBn ? 'অনলাইন' : 'Online') : isBn ? 'সংযোগ হচ্ছে…' : 'Connecting…'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0D111C]/80 px-4 py-3">
          <div className="text-[11px] text-[#9AA6BE]">{isBn ? 'লিংকড WhatsApp' : 'Linked Number'}</div>
          <div className="mt-1 text-sm font-semibold text-white font-mono">
            {isLinked && linkedPhoneMasked ? linkedPhoneMasked : isBn ? 'যুক্ত নয়' : 'Not linked yet'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0D111C]/80 px-4 py-3">
          <div className="text-[11px] text-[#9AA6BE]">{isBn ? 'Meta Cloud API' : 'Meta Cloud API'}</div>
          <div className="mt-1 flex items-center gap-2 text-sm font-semibold">
            <span
              className={`h-2 w-2 rounded-full ${metaReady ? 'bg-[#25D366]' : webhookReady ? 'bg-amber-400' : 'bg-white/30'}`}
              aria-hidden="true"
            />
            <span className={metaReady ? 'text-[#25D366]' : 'text-amber-300'}>
              {metaReady
                ? isBn
                  ? 'সক্রিয়'
                  : 'Connected'
                : isBn
                  ? 'সিক্রেট অপেক্ষায়'
                  : 'Awaiting Secrets'}
            </span>
          </div>
        </div>
      </div>

      {(error || localNotice) && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            error
              ? 'border-rose-500/35 bg-rose-950/35 text-rose-100'
              : 'border-[#25D366]/35 bg-[#25D366]/10 text-[#D1FAE5]'
          }`}
        >
          {error || localNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Pairing + Permissions + Meta Webhook setup */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-3xl border border-white/[0.08] bg-[#0D111C]/85 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#25D366]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">
                  {isBn ? 'WhatsApp যুক্ত করুন' : 'Pair Your WhatsApp'}
                </h2>
              </div>
              {isLinked && (
                <button
                  type="button"
                  disabled={busy === 'unlink'}
                  onClick={() => void handleUnlink()}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/25 px-2.5 text-xs font-medium text-rose-200 hover:bg-rose-950/45 cursor-pointer"
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                  {isBn ? 'ডিসকানেক্ট' : 'Disconnect'}
                </button>
              )}
            </div>

            <p className="text-xs leading-relaxed text-[#9AA6BE]">
              {isBn
                ? 'একটি ওয়ান-টাইম কোড তৈরি করে আপনার WhatsApp থেকে Toki বট নম্বরে পাঠান। তাহলে শুধুমাত্র আপনার নম্বর থেকেই মিউজিক ও চ্যাট কন্ট্রোল করা যাবে।'
                : 'Generate a one-time pairing code and send it from your WhatsApp to your connected Toki WhatsApp number. Only your paired number can control this device.'}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy === 'code'}
                onClick={() => void handleGenerate()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#25D366] px-4 text-xs font-semibold text-[#05140A] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {busy === 'code'
                  ? isBn
                    ? 'তৈরি হচ্ছে…'
                    : 'Generating…'
                  : isBn
                    ? 'লিংক কোড তৈরি করুন'
                    : 'Generate Link Code'}
              </button>
            </div>

            {pendingCode && remainingSec > 0 && (
              <div className="rounded-2xl border border-[#25D366]/35 bg-[#25D366]/[0.07] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#BBF7D0]">
                    {isBn ? 'WhatsApp-এ পাঠান:' : 'Send on WhatsApp:'}
                  </span>
                  <span className="font-mono text-[11px] text-[#9AA6BE] tabular-nums">
                    {remainingMinLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl bg-black/35 px-3 py-2">
                  <code className="font-mono text-sm font-bold tracking-wider text-white">
                    LINK {pendingCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText('code', `LINK ${pendingCode}`)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/15 px-2.5 text-[11px] font-medium text-white/90 hover:border-[#25D366]/50 cursor-pointer"
                  >
                    {copiedKey === 'code' ? (
                      <>
                        <Check className="h-3 w-3 text-[#25D366]" aria-hidden="true" />
                        {isBn ? 'কপি হয়েছে' : 'Copied'}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        {isBn ? 'কপি' : 'Copy'}
                      </>
                    )}
                  </button>
                </div>
                {waDeepLink && (
                  <a
                    href={waDeepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#25D366]/45 bg-[#25D366]/15 text-xs font-semibold text-[#D1FAE5] hover:bg-[#25D366]/25"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {isBn ? 'WhatsApp খুলে পাঠান' : 'Open in WhatsApp'}
                  </a>
                )}
              </div>
            )}

            {/* Direct number save (useful when binding own number ahead of webhook traffic) */}
            <form onSubmit={(e) => void handleManualLink(e)} className="border-t border-white/[0.07] pt-3.5 space-y-2">
              <label htmlFor="wa-phone-input" className="block text-[11px] font-medium text-[#9AA6BE]">
                {isBn ? 'অথবা সরাসরি আপনার নম্বর সেভ করুন (কান্ট্রি কোডসহ)' : 'Or save your WhatsApp number (with country code)'}
              </label>
              <div className="flex gap-2">
                <input
                  id="wa-phone-input"
                  type="tel"
                  inputMode="tel"
                  placeholder="8801XXXXXXXXX"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="min-h-[40px] flex-1 rounded-xl border border-white/10 bg-[#06070B] px-3 text-xs text-white placeholder:text-white/30 focus:border-[#25D366]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy === 'link' || !phoneInput.trim()}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-white/15 bg-white/[0.05] px-3.5 text-xs font-semibold text-white hover:border-[#25D366]/50 disabled:opacity-40 cursor-pointer"
                >
                  {isBn ? 'সেভ' : 'Save'}
                </button>
              </div>
            </form>
          </section>

          {/* Permissions */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#0D111C]/85 p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#7C8CFF]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'কন্ট্রোল পারমিশন' : 'Remote Permissions'}
              </h2>
            </div>

            {[
              {
                key: 'allowMusicControl' as const,
                Icon: Music,
                label: isBn ? 'মিউজিক ও ভলিউম কন্ট্রোল' : 'Music & Volume Control',
                desc: isBn ? 'play, pause, next, volume, mute' : 'play, pause, next, volume, mute',
              },
              {
                key: 'allowAiChat' as const,
                Icon: MessageSquare,
                label: isBn ? 'WhatsApp AI চ্যাট উত্তর' : 'Toki AI Chat Replies',
                desc: isBn ? 'সাধারণ মেসেজে Toki উত্তর দেবে' : 'Reply naturally to chats with Toki AI',
              },
              {
                key: 'speakReplies' as const,
                Icon: Volume2,
                label: isBn ? 'উত্তর জোরে পড়ে শোনাও' : 'Speak WhatsApp Replies Aloud',
                desc: isBn ? 'WhatsApp চ্যাটের উত্তর Toki ভয়েসে বলবে' : 'Read AI replies out loud on this device',
              },
              {
                key: 'allowSystemControl' as const,
                Icon: Power,
                label: isBn ? 'স্লিপ / ওয়েক / নিউজ / সার্চ' : 'Sleep / Wake / News / Search',
                desc: isBn ? 'খবর পড়া, ওয়েব সার্চ ও ঘুম/জাগা কন্ট্রোল' : 'Allow news briefing, search, wake & sleep',
              },
            ].map(({ key, Icon, label, desc }) => (
              <label key={key} className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#9AA6BE]" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white/95">{label}</div>
                    <div className="text-[11px] text-[#9AA6BE]">{desc}</div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={permissions[key]}
                  onChange={(e) =>
                    void onUpdatePermissions({
                      ...permissions,
                      [key]: e.target.checked,
                    })
                  }
                  className="h-5 w-5 shrink-0 accent-[#25D366]"
                />
              </label>
            ))}
          </section>

          {/* Meta Webhook Setup Reference */}
          <section className="rounded-3xl border border-white/[0.08] bg-[#0D111C]/85 p-5 space-y-2.5 text-xs text-[#9AA6BE]">
            <div className="font-semibold text-white">
              {isBn ? 'Meta WhatsApp Cloud API Webhook' : 'Meta WhatsApp Cloud API Webhook'}
            </div>
            <p className="leading-relaxed">
              {metaReady
                ? isBn
                  ? 'Webhook সিক্রেট কনফিগার করা আছে এবং HMAC-SHA256 সিগনেচার যাচাই সক্রিয়।'
                  : 'Webhook secrets are configured with HMAC-SHA256 signature verification enabled.'
                : isBn
                  ? 'বাইরের WhatsApp অ্যাপ থেকে সরাসরি মেসেজ পেতে Settings → Secrets-এ WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID এবং WHATSAPP_BOT_NUMBER যোগ করুন।'
                  : 'To receive real messages from the WhatsApp mobile app, add WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_BOT_NUMBER in Settings → Secrets.'}
            </p>
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-black/30 px-3 py-2">
              <code className="flex-1 truncate font-mono text-[11px] text-white/85">{webhookUrl}</code>
              <button
                type="button"
                onClick={() => void copyText('webhook', webhookUrl)}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-white/15 px-2 text-[11px] text-white/85 hover:border-[#25D366]/50 cursor-pointer"
              >
                {copiedKey === 'webhook' ? <Check className="h-3 w-3 text-[#25D366]" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'webhook' ? (isBn ? 'কপি' : 'Copied') : isBn ? 'কপি' : 'Copy'}
              </button>
            </div>
          </section>
        </div>

        {/* Right: Live WhatsApp Remote Chat & Quick Commands */}
        <section className="flex flex-col rounded-3xl border border-white/[0.08] bg-[#0D111C]/85 lg:col-span-7 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'লাইভ WhatsApp কমান্ড চ্যাট' : 'Live WhatsApp Command Chat'}
              </h2>
              <p className="text-[11px] text-[#9AA6BE]">
                {metaReady
                  ? isBn
                    ? 'WhatsApp ও এখানে পাঠানো সব কমান্ড সিঙ্ক হচ্ছে'
                    : 'Synced with your real WhatsApp messages in real time'
                  : isBn
                    ? 'ডিরেক্ট টেস্ট মোড — Meta সিক্রেট ছাড়াই এখনই সব কমান্ড চালিয়ে দেখুন'
                    : 'Direct test mode — run real music & AI chat commands right now'}
              </p>
            </div>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={() => void onClearLogs()}
                aria-label={isBn ? 'হিস্ট্রি পরিষ্কার করো' : 'Clear history'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-[#9AA6BE] hover:border-rose-500/40 hover:text-rose-200 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Quick command buttons */}
          <div className="flex flex-wrap gap-1.5 border-b border-white/[0.06] bg-white/[0.015] px-4 py-2.5">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={busy === 'cmd'}
                onClick={() => void runCommand(cmd)}
                className="rounded-lg border border-white/10 bg-[#06070B]/80 px-2.5 py-1 text-[11px] font-medium text-white/85 transition-colors hover:border-[#25D366]/55 hover:text-[#25D366] disabled:opacity-45 cursor-pointer"
              >
                {cmd}
              </button>
            ))}
          </div>

          {/* Synced message log */}
          <div className="toki-scrollbar flex-1 space-y-3 overflow-y-auto px-5 py-4 min-h-[280px] max-h-[420px]">
            {logs.length === 0 ? (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center text-center text-xs text-[#9AA6BE]">
                <MessageSquare className="mb-2 h-7 w-7 text-white/20" aria-hidden="true" />
                <p>
                  {isBn
                    ? 'উপরের যেকোনো কমান্ডে ট্যাপ করুন অথবা নিচে লিখে পাঠান।'
                    : 'Tap any quick command above or type a message below to control Toki.'}
                </p>
              </div>
            ) : (
              [...logs].reverse().map((item) => (
                <div key={item.logId} className="space-y-1.5">
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#0F5132]/75 px-3.5 py-2 text-xs text-white border border-[#25D366]/25">
                      <div className="whitespace-pre-wrap break-words">{item.text}</div>
                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-[#BBF7D0]/80">
                        <span>{item.source === 'whatsapp' ? 'WhatsApp' : 'Direct'}</span>
                        <span>·</span>
                        <span>{item.commandType}</span>
                      </div>
                    </div>
                  </div>
                  {item.reply && (
                    <div className="flex justify-start">
                      <div className="max-w-[88%] rounded-2xl rounded-tl-sm border border-white/[0.08] bg-white/[0.04] px-3.5 py-2 text-xs text-white/95 whitespace-pre-wrap break-words">
                        {item.reply}
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Input composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runCommand(commandInput);
            }}
            className="flex items-center gap-2 border-t border-white/[0.08] bg-[#090C14] p-3.5"
          >
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder={
                isBn
                  ? 'যেমন: play lofi, volume 80, sleep, অথবা প্রশ্ন করুন…'
                  : 'Try: play lofi, volume 80, sleep, or chat with Toki…'
              }
              className="min-h-[42px] flex-1 rounded-xl border border-white/10 bg-[#06070B] px-3.5 text-xs text-white placeholder:text-white/35 focus:border-[#25D366]/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy === 'cmd' || !commandInput.trim()}
              className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl bg-[#25D366] px-4 text-xs font-semibold text-[#05140A] hover:opacity-90 disabled:opacity-40 cursor-pointer"
              aria-label={isBn ? 'পাঠান' : 'Send command'}
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
