import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Award,
  Brain,
  CalendarClock,
  Check,
  Download,
  Flag,
  Flame,
  Loader2,
  Music2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  AiPersonality,
  DailyCompanionPayload,
  MemoryCategory,
  UserMood,
} from '../types/toki';
import {
  AI_PERSONALITIES,
  MOOD_MAP,
  MOOD_PLAYLISTS,
  PERSONALITY_MAP,
  USER_MOODS,
} from '../utils/personalityPrompts';
import {
  addMemory,
  addScheduledMessage,
  addSecretNote,
  clearMemories,
  getStreakMilestones,
  getTodayDateKey,
  markDailyChallengeDone,
  removeMemory,
  removeScheduledMessage,
  removeSecretNote,
  toggleReportSecretNote,
  type CompanionState,
} from '../utils/companionStore';

interface CompanionHubProps {
  uiLanguage: 'bn' | 'en';
  personality: AiPersonality;
  mood: UserMood | null;
  companionState: CompanionState;
  onUpdateCompanionState: (updater: (prev: CompanionState) => CompanionState) => void;
  onChangePersonality: (p: AiPersonality) => void;
  onChangeMood: (m: UserMood | null) => void;
  onPlayPlaylist: (query: string) => void;
  onStartConversation: (starter: string) => void;
  onSpeakText: (text: string) => void;
}

const MEMORY_CATEGORIES: Array<{ id: MemoryCategory; en: string; bn: string }> = [
  { id: 'interest', en: 'Interest', bn: 'আগ্রহ' },
  { id: 'music', en: 'Music', bn: 'গান' },
  { id: 'preference', en: 'Preference', bn: 'পছন্দ' },
  { id: 'context', en: 'Context', bn: 'প্রসঙ্গ' },
];

export function CompanionHub({
  uiLanguage,
  personality,
  mood,
  companionState,
  onUpdateCompanionState,
  onChangePersonality,
  onChangeMood,
  onPlayPlaylist,
  onStartConversation,
  onSpeakText,
}: CompanionHubProps) {
  const isBn = uiLanguage === 'bn';
  const [subTab, setSubTab] = useState<'overview' | 'memory' | 'social' | 'wrapped'>('overview');
  const [dailyLoading, setDailyLoading] = useState(false);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [memInput, setMemInput] = useState('');
  const [memCategory, setMemCategory] = useState<MemoryCategory>('interest');
  const [schedRecipient, setSchedRecipient] = useState('');
  const [schedText, setSchedText] = useState('');
  const [schedWhen, setSchedWhen] = useState('');
  const [secretInput, setSecretInput] = useState('');
  const wrappedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const todayKey = getTodayDateKey();
  const daily = companionState.dailyCache?.dateKey === todayKey ? companionState.dailyCache : null;
  const challengeDone = companionState.completedChallengeDates.includes(todayKey);
  const milestones = useMemo(
    () => getStreakMilestones(companionState.streakDays),
    [companionState.streakDays]
  );

  const totalScore = useMemo(
    () => companionState.gameScores.reduce((acc, g) => acc + g.score, 0),
    [companionState.gameScores]
  );

  const fetchDaily = useCallback(async () => {
    setDailyLoading(true);
    setDailyError(null);
    try {
      const res = await fetch('/api/companion/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: isBn ? 'bn' : 'en',
          personality,
          mood,
          memories: companionState.memories.slice(0, 10).map((m) => m.content),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as DailyCompanionPayload & {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(data.message || 'Could not load daily briefing.');
      }
      onUpdateCompanionState((prev) => ({
        ...prev,
        dailyCache: data,
      }));
    } catch (err) {
      setDailyError(err instanceof Error ? err.message : 'Unable to reach Toki right now.');
    } finally {
      setDailyLoading(false);
    }
  }, [companionState.memories, isBn, mood, onUpdateCompanionState, personality]);

  // Draw Toki Wrapped Canvas card when wrapped tab is visible
  useEffect(() => {
    if (subTab !== 'wrapped' || !wrappedCanvasRef.current) return;
    const canvas = wrappedCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 900;
    const h = 540;
    canvas.width = w;
    canvas.height = h;

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#070914');
    grad.addColorStop(0.45, '#131A38');
    grad.addColorStop(0.8, '#2B1647');
    grad.addColorStop(1, '#3B1230');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle aurora orb
    const orb = ctx.createRadialGradient(720, 130, 10, 720, 130, 260);
    orb.addColorStop(0, 'rgba(124, 140, 255, 0.35)');
    orb.addColorStop(1, 'rgba(124, 140, 255, 0)');
    ctx.fillStyle = orb;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, w - 56, h - 56);

    ctx.fillStyle = '#9AA6BE';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('TOKI AI  ·  ZENTRY STUDIO', 60, 82);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 46px system-ui, -apple-system, sans-serif';
    ctx.fillText('My Toki Wrapped', 60, 142);

    const pMeta = PERSONALITY_MAP[personality];
    const mMeta = mood ? MOOD_MAP[mood] : null;
    ctx.fillStyle = '#C7D2FE';
    ctx.font = '500 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Active Vibe: ${pMeta.nameEn}${mMeta ? `  ·  Mood: ${mMeta.labelEn}` : ''}`, 60, 186);

    const stats = [
      { label: 'STREAK', value: `${companionState.streakDays}d` },
      { label: 'INTERACTIONS', value: String(companionState.totalInteractions) },
      { label: 'GAME SCORE', value: String(totalScore) },
      { label: 'MEMORIES', value: String(companionState.memories.length) },
    ];
    stats.forEach((st, idx) => {
      const x = 60 + idx * 198;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x, 240, 178, 128);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.strokeRect(x, 240, 178, 128);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 40px system-ui, -apple-system, sans-serif';
      ctx.fillText(st.value, x + 22, 304);
      ctx.fillStyle = '#9AA6BE';
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(st.label, x + 22, 340);
    });

    const unlocked = milestones.filter((m) => m.unlocked).map((m) => m.labelEn);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      unlocked.length > 0
        ? `Milestones: ${unlocked.join(' · ')}`
        : 'Keep chatting daily to unlock 7d, 30d & 100d streak badges.',
      60,
      440
    );

    ctx.fillStyle = 'rgba(154,166,190,0.8)';
    ctx.font = '500 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(todayKey, 60, 484);
  }, [
    companionState.memories.length,
    companionState.streakDays,
    companionState.totalInteractions,
    milestones,
    mood,
    personality,
    subTab,
    todayKey,
    totalScore,
  ]);

  const handleDownloadWrapped = () => {
    const canvas = wrappedCanvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `toki-wrapped-${todayKey}.png`;
    a.click();
  };

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memInput.trim()) return;
    onUpdateCompanionState((prev) => addMemory(prev, memCategory, memInput));
    setMemInput('');
  };

  const handleAddScheduled = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedText.trim() || !schedWhen) return;
    onUpdateCompanionState((prev) =>
      addScheduledMessage(prev, schedRecipient || (isBn ? 'নিজের জন্য' : 'Self Note'), schedText, schedWhen)
    );
    setSchedRecipient('');
    setSchedText('');
    setSchedWhen('');
  };

  const handleAddSecret = (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretInput.trim()) return;
    onUpdateCompanionState((prev) => addSecretNote(prev, secretInput));
    setSecretInput('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Streak */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.02em] text-[#7C8CFF]">
            {isBn ? 'এআই কম্প্যানিয়ন হাব · জেন্ট্রি স্টুডিও' : 'AI Companion Hub · Zentry Studio'}
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
            {isBn ? 'তোমার ব্যক্তিগত ' : 'Your Personal '}
            <span className="text-[#A78BFA]">Toki</span>
          </h1>
        </div>
        <div className="flex items-center gap-4 border border-white/[0.08] bg-[#0D111C]/80 px-4 py-2.5 rounded-2xl">
          <div className="flex items-center gap-2 text-amber-300">
            <Flame className="h-4 w-4" aria-hidden="true" />
            <span className="text-sm font-bold tabular-nums">{companionState.streakDays}d</span>
          </div>
          <span className="h-4 w-px bg-white/10" aria-hidden="true" />
          <span className="text-xs text-[#9AA6BE]">
            {isBn ? 'ডেইলি স্ট্রিক' : 'Daily streak'}
          </span>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex gap-2 overflow-x-auto border-b border-white/[0.07] pb-2">
        {[
          { id: 'overview' as const, label: isBn ? 'ওভারভিউ ও মুড' : 'Personality & Daily', Icon: Sparkles },
          { id: 'memory' as const, label: isBn ? 'এআই মেমোরি' : 'AI Memory', Icon: Brain },
          { id: 'social' as const, label: isBn ? 'নোট ও শিডিউল' : 'Future & Secrets', Icon: CalendarClock },
          { id: 'wrapped' as const, label: isBn ? 'টকি র‍্যাপড' : 'Toki Wrapped', Icon: Award },
        ].map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#7C8CFF]/18 text-white border border-[#7C8CFF]/45'
                  : 'text-[#9AA6BE] hover:text-white border border-transparent hover:bg-white/[0.04]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {subTab === 'overview' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-6"
        >
          {/* 5 AI Personalities */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'টকির পার্সোনালিটি বেছে নাও' : 'Choose Toki’s Personality'}
              </h2>
              <span className="text-xs text-[#9AA6BE]">
                {isBn ? 'চ্যাট ও লাইভ ভয়েসে সাথে সাথে কার্যকর হবে' : 'Applies live to chat & voice'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {AI_PERSONALITIES.map((item) => {
                const selected = personality === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onChangePersonality(item.id)}
                    className={`group rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#7C8CFF]/60 bg-[#7C8CFF]/[0.12] shadow-[0_8px_28px_rgba(78,139,255,0.16)]'
                        : 'border-white/[0.07] bg-[#0D111C]/75 hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: item.accent }}
                        aria-hidden="true"
                      />
                      {selected && <Check className="h-3.5 w-3.5 text-[#7C8CFF]" aria-hidden="true" />}
                    </div>
                    <p className="mt-3 text-sm font-semibold text-white">
                      {isBn ? item.nameBn : item.nameEn}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#9AA6BE]">
                      {isBn ? item.taglineBn : item.taglineEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Mood Selector */}
          <section className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/75 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'আজ তোমার মুড কেমন?' : 'How are you feeling right now?'}
              </h2>
              <span className="text-[11px] text-[#9AA6BE]">
                {isBn
                  ? 'এটি কেবল আড্ডার টোন বদলায় — কোনো মেডিকেল বা ইমোশন ডায়াগনসিস নয়।'
                  : 'Used only to tailor tone & playlists — never diagnoses emotions or health.'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {USER_MOODS.map((m) => {
                const active = mood === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeMood(active ? null : m.id)}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-white/40 bg-white/[0.12] text-white'
                        : 'border-white/[0.08] bg-white/[0.02] text-[#9AA6BE] hover:text-white hover:border-white/20'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: m.color }}
                      aria-hidden="true"
                    />
                    <span>{isBn ? m.labelBn : m.labelEn}</span>
                  </button>
                );
              })}
            </div>
            {mood && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
                <p className="text-xs text-[#CBD5E1]">
                  {isBn
                    ? `তোমার মুডের সাথে মিলিয়ে সাজেশন: ${MOOD_MAP[mood].playlistTitleBn}`
                    : `Mood-matched playlist ready: ${MOOD_MAP[mood].playlistTitleEn}`}
                </p>
                <button
                  type="button"
                  onClick={() => onPlayPlaylist(MOOD_MAP[mood].playlistQuery)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C8CFF]/20 border border-[#7C8CFF]/40 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7C8CFF]/30 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isBn ? 'গান চালাও' : 'Play Mood Mix'}</span>
                </button>
              </div>
            )}
          </section>

          {/* Daily Companion */}
          <section className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Sun className="h-4 w-4 text-amber-300" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">
                  {isBn ? 'ডেইলি কম্প্যানিয়ন' : 'Daily Companion'}
                </h2>
              </div>
              <button
                type="button"
                disabled={dailyLoading}
                onClick={() => void fetchDaily()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white hover:border-[#7C8CFF]/50 cursor-pointer disabled:opacity-50"
              >
                {dailyLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{daily ? (isBn ? 'রিফ্রেশ' : 'Refresh') : isBn ? 'আজকের বার্তা নাও' : 'Generate Today'}</span>
              </button>
            </div>

            {dailyError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {dailyError}
              </p>
            )}

            {!daily && !dailyLoading && (
              <p className="text-xs leading-relaxed text-[#9AA6BE]">
                {isBn
                  ? 'তোমার পার্সোনালিটি, মুড ও মেমোরি অনুযায়ী গুড মর্নিং বার্তা, ডেইলি চ্যালেঞ্জ, মজার তথ্য ও কথোপকথন শুরু করার আইডিয়া তৈরি করতে বাটনে ট্যাপ করো।'
                  : 'Tap “Generate Today” for your personalized greeting, motivation, surprising fact, daily challenge, and conversation starters.'}
              </p>
            )}

            {daily && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <p className="text-sm font-medium text-white">{daily.greeting}</p>
                  <p className="text-xs leading-relaxed text-[#CBD5E1]">{daily.motivation}</p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSpeakText(`${daily.greeting} ${daily.motivation}`)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#7C8CFF]/35 px-2.5 py-1 text-[11px] font-medium text-[#7C8CFF] hover:bg-[#7C8CFF]/10 cursor-pointer"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>{isBn ? 'টকির কণ্ঠে শোনো' : 'Hear Toki'}</span>
                    </button>
                  </div>
                </div>
                <div className="space-y-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9AA6BE]">
                      {isBn ? 'আজকের তথ্য' : 'Fun Fact'}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-white/90">{daily.fact}</p>
                  </div>
                  <div className="border-t border-white/[0.06] pt-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#A78BFA]">
                        {isBn ? 'ডেইলি চ্যালেঞ্জ' : 'Daily Challenge'}
                      </p>
                      <button
                        type="button"
                        onClick={() => onUpdateCompanionState(markDailyChallengeDone)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                          challengeDone
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-white/[0.06] text-white hover:bg-[#7C8CFF]/20 border border-white/10'
                        }`}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>{challengeDone ? (isBn ? 'সম্পন্ন' : 'Done') : isBn ? 'ডান!' : 'Mark Done'}</span>
                      </button>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-white/90">{daily.challenge}</p>
                  </div>
                </div>
                {daily.starters.length > 0 && (
                  <div className="md:col-span-2 flex flex-wrap gap-2 pt-1">
                    {daily.starters.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onStartConversation(s)}
                        className="rounded-xl border border-white/[0.09] bg-white/[0.03] px-3 py-1.5 text-xs text-[#E2E8F0] hover:border-[#7C8CFF]/50 hover:text-white cursor-pointer"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Mood Playlists */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Music2 className="h-4 w-4 text-[#7C8CFF]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'মুড ও ভাইব প্লেলিস্ট' : 'Mood & Vibe Playlists'}
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {MOOD_PLAYLISTS.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => onPlayPlaylist(pl.query)}
                  className="group flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-[#0D111C]/75 p-4 text-left transition-all hover:border-[#7C8CFF]/45 cursor-pointer"
                >
                  <div>
                    <div
                      className="h-1.5 w-10 rounded-full"
                      style={{ backgroundColor: pl.accent }}
                      aria-hidden="true"
                    />
                    <p className="mt-3 text-sm font-semibold text-white">
                      {isBn ? pl.titleBn : pl.titleEn}
                    </p>
                    <p className="mt-1 text-xs text-[#9AA6BE]">
                      {isBn ? pl.subtitleBn : pl.subtitleEn}
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#7C8CFF] group-hover:translate-x-0.5 transition-transform">
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isBn ? 'প্লে করো' : 'Play Now'}</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </motion.div>
      )}

      {subTab === 'memory' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          <div className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  {isBn ? 'ইউজার-কন্ট্রোল্ড লং-টার্ম মেমোরি' : 'User-Controlled AI Memory'}
                </h2>
                <p className="mt-1 text-xs text-[#9AA6BE]">
                  {isBn
                    ? 'শুধুমাত্র তুমি যা যোগ করবে তা-ই টকি মনে রাখবে। যেকোনো সময় মুছে ফেলতে পারবে।'
                    : 'Toki only remembers items you explicitly approve below. Stored locally in your browser.'}
                </p>
              </div>
              {companionState.memories.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateCompanionState(clearMemories)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isBn ? 'সব মুছো' : 'Clear All'}</span>
                </button>
              )}
            </div>

            <form onSubmit={handleAddMemory} className="flex flex-col gap-2.5 sm:flex-row">
              <select
                value={memCategory}
                onChange={(e) => setMemCategory(e.target.value as MemoryCategory)}
                aria-label="Memory category"
                className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white focus:border-[#7C8CFF] focus:outline-none"
              >
                {MEMORY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isBn ? c.bn : c.en}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={memInput}
                onChange={(e) => setMemInput(e.target.value)}
                maxLength={180}
                placeholder={
                  isBn
                    ? 'যেমন: আমার প্রিয় ব্যান্ড আর্টসেল / আমি রাতের বেলা কোডিং করি'
                    : 'e.g., Favorite band is Artcell / I love late-night tea'
                }
                className="flex-1 rounded-xl border border-white/10 bg-[#06070B] px-3.5 py-2.5 text-xs text-white placeholder:text-[#64748B] focus:border-[#7C8CFF] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#7C8CFF] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isBn ? 'যোগ করো' : 'Remember'}</span>
              </button>
            </form>

            {companionState.memories.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-[#9AA6BE]">
                {isBn
                  ? 'এখনো কোনো মেমোরি সেভ করা হয়নি। তোমার পছন্দ যোগ করলে টকি সেভাবে কথা বলবে।'
                  : 'No memories saved yet. Add your favorite music, hobbies, or vibe preferences above.'}
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {companionState.memories.map((m) => {
                  const cat = MEMORY_CATEGORIES.find((c) => c.id === m.category);
                  return (
                    <li key={m.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7C8CFF]">
                          {isBn ? cat?.bn : cat?.en}
                        </p>
                        <p className="mt-0.5 text-sm text-white/90 break-words">{m.content}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateCompanionState((prev) => removeMemory(prev, m.id))}
                        aria-label="Delete memory"
                        className="rounded-lg p-1.5 text-[#9AA6BE] hover:bg-white/[0.05] hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </motion.div>
      )}

      {subTab === 'social' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 gap-5 lg:grid-cols-2"
        >
          {/* Future Messages */}
          <section className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'ফিউচার মেসেজ (শিডিউলড)' : 'Future Messages'}
              </h2>
              <p className="mt-1 text-xs text-[#9AA6BE]">
                {isBn
                  ? 'তোমার নিজের বা বন্ধুর জন্য ভবিষ্যতের নোট লিখে রাখো (লোকাল রিমাইন্ডার হিসেবে সংরক্ষিত থাকে)।'
                  : 'Schedule time-capsule notes locally for a future date and time.'}
              </p>
            </div>
            <form onSubmit={handleAddScheduled} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={schedRecipient}
                  onChange={(e) => setSchedRecipient(e.target.value)}
                  maxLength={60}
                  placeholder={isBn ? 'প্রাপকের নাম (যেমন: রফি / আমি)' : 'Recipient (e.g., Future Me)'}
                  className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#7C8CFF] focus:outline-none"
                />
                <input
                  type="datetime-local"
                  value={schedWhen}
                  onChange={(e) => setSchedWhen(e.target.value)}
                  required
                  className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2 text-xs text-white focus:border-[#7C8CFF] focus:outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={schedText}
                onChange={(e) => setSchedText(e.target.value)}
                maxLength={400}
                required
                placeholder={isBn ? 'ভবিষ্যতের মেসেজ লেখো...' : 'Write a note for the future...'}
                className="w-full rounded-xl border border-white/10 bg-[#06070B] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#7C8CFF] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer"
              >
                <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isBn ? 'শিডিউল করো' : 'Schedule Note'}</span>
              </button>
            </form>
            {companionState.scheduledMessages.length > 0 && (
              <ul className="divide-y divide-white/[0.06]">
                {companionState.scheduledMessages.map((sm) => {
                  const due = new Date(sm.deliverAt).getTime() <= Date.now();
                  return (
                    <li key={sm.id} className="flex items-start justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white">
                          {sm.recipientLabel}{' '}
                          <span className="font-normal text-[#9AA6BE]">
                            · {new Date(sm.deliverAt).toLocaleString()} {due ? (isBn ? '(সময় হয়েছে!)' : '(Ready!)') : ''}
                          </span>
                        </p>
                        <p className="mt-1 text-xs text-[#CBD5E1] break-words">{sm.text}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onUpdateCompanionState((prev) => removeScheduledMessage(prev, sm.id))}
                        className="p-1 text-[#9AA6BE] hover:text-rose-300 cursor-pointer"
                        aria-label="Delete scheduled note"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Secret Questions + Moderation */}
          <section className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isBn ? 'সিক্রেট কোয়েশ্চেন বক্স' : 'Secret Questions Box'}
              </h2>
              <p className="mt-1 text-xs text-[#9AA6BE]">
                {isBn
                  ? 'বন্ধুদের আড্ডার জন্য প্রশ্ন জমা রাখো — রিপোর্ট ও রিমুভ কন্ট্রোলসহ।'
                  : 'Save anonymous prompts for your friend circle with report & delete moderation.'}
              </p>
            </div>
            <form onSubmit={handleAddSecret} className="flex gap-2">
              <input
                type="text"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                maxLength={260}
                placeholder={isBn ? 'একটি গোপন প্রশ্ন লেখো...' : 'Drop a secret question...'}
                className="flex-1 rounded-xl border border-white/10 bg-[#06070B] px-3 py-2 text-xs text-white placeholder:text-[#64748B] focus:border-[#7C8CFF] focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-white/[0.1] px-4 py-2 text-xs font-semibold text-white hover:bg-[#7C8CFF]/30 cursor-pointer"
              >
                {isBn ? 'জমা' : 'Add'}
              </button>
            </form>
            {companionState.secretNotes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-[#9AA6BE]">
                {isBn ? 'কোনো প্রশ্ন জমা নেই।' : 'No secret questions yet.'}
              </p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {companionState.secretNotes.map((note) => (
                  <li key={note.id} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className={`text-xs ${note.reported ? 'text-rose-200 line-through opacity-70' : 'text-white/90'}`}>
                        {note.question}
                      </p>
                      {note.reported && (
                        <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-rose-300">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          {isBn ? 'রিপোর্ট করা হয়েছে' : 'Flagged for moderation'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!note.reported && (
                        <button
                          type="button"
                          onClick={() => onUpdateCompanionState((prev) => toggleReportSecretNote(prev, note.id))}
                          className="p-1.5 text-[#9AA6BE] hover:text-amber-300 cursor-pointer"
                          title={isBn ? 'রিপোর্ট করো' : 'Report'}
                          aria-label="Report question"
                        >
                          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onUpdateCompanionState((prev) => removeSecretNote(prev, note.id))}
                        className="p-1.5 text-[#9AA6BE] hover:text-rose-300 cursor-pointer"
                        aria-label="Delete question"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </motion.div>
      )}

      {subTab === 'wrapped' && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-5"
        >
          <div className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  {isBn ? 'শেয়ারেবল টকি র‍্যাপড কার্ড' : 'Shareable Toki Wrapped Card'}
                </h2>
                <p className="mt-1 text-xs text-[#9AA6BE]">
                  {isBn
                    ? 'তোমার আসল স্ট্রিক, গেম স্কোর ও অ্যাক্টিভিটি দিয়ে ডাউনলোডযোগ্য PNG কার্ড তৈরি করো।'
                    : 'Generated from your real activity, streak, personality, and game scores.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadWrapped}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isBn ? 'PNG ডাউনলোড' : 'Download PNG'}</span>
              </button>
            </div>
            <div className="overflow-hidden rounded-2xl border border-white/10">
              <canvas ref={wrappedCanvasRef} className="w-full h-auto block" />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
              {milestones.map((m) => (
                <div
                  key={m.days}
                  className={`rounded-xl border p-3.5 ${
                    m.unlocked
                      ? 'border-amber-400/40 bg-amber-400/[0.08]'
                      : 'border-white/[0.07] bg-white/[0.02]'
                  }`}
                >
                  <p className="text-xs font-semibold text-white">
                    {isBn ? m.labelBn : m.labelEn}
                  </p>
                  <p className="mt-1 text-[11px] text-[#9AA6BE]">
                    {m.unlocked
                      ? isBn
                        ? 'আনলক করা হয়েছে'
                        : 'Unlocked'
                      : isBn
                        ? `আরো ${Math.max(0, m.days - companionState.streakDays)} দিন বাকি`
                        : `${Math.max(0, m.days - companionState.streakDays)} days left`}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
