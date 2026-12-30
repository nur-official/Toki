import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Download,
  Flame,
  HeartHandshake,
  Loader2,
  RotateCcw,
  SmilePlus,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { recordGameScore, type CompanionState } from '../utils/companionStore';

interface GamesHubProps {
  uiLanguage: 'bn' | 'en';
  companionState: CompanionState;
  onUpdateCompanionState: (updater: (prev: CompanionState) => CompanionState) => void;
}

type GameTab = 'tod' | 'battle' | 'story' | 'meme' | 'compat';

interface BattleQuestion {
  kind: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  topic: string;
}

interface StoryState {
  genre: string;
  title: string;
  history: Array<{ scene: string; choice?: string }>;
  currentScene: string;
  choices: string[];
  isEnding: boolean;
}

interface MemeResult {
  topText: string;
  bottomText: string;
  tag: string;
  templateMood: 'aurora' | 'sunset' | 'midnight' | 'emerald';
}

interface CompatResult {
  nameA: string;
  nameB: string;
  score: number;
  duoTitle: string;
  reading: string;
  sharedActivity: string;
}

const MEME_PALETTES: Record<MemeResult['templateMood'], [string, string, string]> = {
  aurora: ['#080B18', '#1C2452', '#4C1D6E'],
  sunset: ['#1A0B14', '#4A1838', '#8A3B1E'],
  midnight: ['#05070E', '#111827', '#1E3A5F'],
  emerald: ['#041512', '#0B3A32', '#134E4A'],
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(/\s+/);
  let line = '';
  let currY = y;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, currY);
      line = words[i];
      currY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, currY);
}

export function GamesHub({
  uiLanguage,
  companionState,
  onUpdateCompanionState,
}: GamesHubProps) {
  const isBn = uiLanguage === 'bn';
  const langParam = isBn ? 'bn' : 'en';
  const [tab, setTab] = useState<GameTab>('tod');
  const [error, setError] = useState<string | null>(null);

  // Truth or Dare state
  const [todType, setTodType] = useState<'truth' | 'dare' | 'random'>('random');
  const [todDiff, setTodDiff] = useState<'easy' | 'medium' | 'bold'>('medium');
  const [todPlayers, setTodPlayers] = useState('');
  const [todTurnIdx, setTodTurnIdx] = useState(0);
  const [todLoading, setTodLoading] = useState(false);
  const [todResult, setTodResult] = useState<{ type: string; prompt: string; twist: string; player: string } | null>(null);
  const [todAvoid, setTodAvoid] = useState<string[]>([]);

  // Daily Battle state
  const [battleKind, setBattleKind] = useState<'quiz' | 'riddle' | 'brain'>('quiz');
  const [battleLoading, setBattleLoading] = useState(false);
  const [battleQ, setBattleQ] = useState<BattleQuestion | null>(null);
  const [battlePick, setBattlePick] = useState<number | null>(null);
  const [battleStreak, setBattleStreak] = useState(0);
  const [battleAvoid, setBattleAvoid] = useState<string[]>([]);

  // AI Story Mode state
  const [storyGenre, setStoryGenre] = useState('dhaka-mystery');
  const [storyLoading, setStoryLoading] = useState(false);
  const [story, setStory] = useState<StoryState | null>(null);

  // Meme Generator state
  const [memeTopic, setMemeTopic] = useState('');
  const [memeStyle, setMemeStyle] = useState<'relatable' | 'desi' | 'roast' | 'wholesome'>('desi');
  const [memeLang, setMemeLang] = useState<'banglish' | 'bn' | 'en'>(isBn ? 'banglish' : 'en');
  const [memeLoading, setMemeLoading] = useState(false);
  const [meme, setMeme] = useState<MemeResult | null>(null);
  const memeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Compatibility state
  const [nameA, setNameA] = useState('');
  const [nameB, setNameB] = useState('');
  const [compatVibe, setCompatVibe] = useState('best-friends');
  const [compatLoading, setCompatLoading] = useState(false);
  const [compat, setCompat] = useState<CompatResult | null>(null);

  const playerList = todPlayers
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const runTod = async () => {
    setError(null);
    setTodLoading(true);
    const activePlayer =
      playerList.length > 0 ? playerList[todTurnIdx % playerList.length] : isBn ? 'তুমি' : 'You';
    try {
      const res = await fetch('/api/games/truth-or-dare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: todType,
          difficulty: todDiff,
          category: 'friends',
          playerName: activePlayer,
          language: langParam,
          avoid: todAvoid,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not generate prompt.');
      setTodResult({
        type: data.type,
        prompt: data.prompt,
        twist: data.twist,
        player: activePlayer,
      });
      setTodAvoid((prev) => [data.prompt, ...prev].slice(0, 6));
      setTodTurnIdx((prev) => prev + 1);
      onUpdateCompanionState((prev) => recordGameScore(prev, 'truth-or-dare', 10, `${data.type.toUpperCase()} · ${activePlayer}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setTodLoading(false);
    }
  };

  const runBattle = async () => {
    setError(null);
    setBattleLoading(true);
    setBattlePick(null);
    try {
      const res = await fetch('/api/games/battle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: battleKind,
          difficulty: 'medium',
          language: langParam,
          avoid: battleAvoid,
        }),
      });
      const data = (await res.json()) as BattleQuestion & { message?: string };
      if (!res.ok) throw new Error(data.message || 'Could not load challenge.');
      setBattleQ(data);
      setBattleAvoid((prev) => [data.question, ...prev].slice(0, 6));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBattleLoading(false);
    }
  };

  const handleBattleAnswer = (idx: number) => {
    if (!battleQ || battlePick !== null) return;
    setBattlePick(idx);
    if (idx === battleQ.correctIndex) {
      const nextStreak = battleStreak + 1;
      setBattleStreak(nextStreak);
      onUpdateCompanionState((prev) =>
        recordGameScore(prev, 'battle', 20 + nextStreak * 5, `${battleQ.topic} (Streak ${nextStreak})`)
      );
    } else {
      setBattleStreak(0);
    }
  };

  const runStory = async (userChoice?: string) => {
    setError(null);
    setStoryLoading(true);
    const nextHistory = story
      ? [...story.history, { scene: story.currentScene, choice: userChoice }]
      : [];
    try {
      const res = await fetch('/api/games/story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          genre: storyGenre,
          history: userChoice ? nextHistory : [],
          userChoice,
          language: langParam,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not generate story turn.');
      setStory({
        genre: storyGenre,
        title: data.title,
        history: userChoice ? nextHistory : [],
        currentScene: data.scene,
        choices: data.choices || [],
        isEnding: Boolean(data.isEnding),
      });
      if (data.isEnding) {
        onUpdateCompanionState((prev) => recordGameScore(prev, 'story', 40, data.title || 'Story Finished'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setStoryLoading(false);
    }
  };

  const runMeme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memeTopic.trim()) return;
    setError(null);
    setMemeLoading(true);
    try {
      const res = await fetch('/api/games/meme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: memeTopic.trim(),
          style: memeStyle,
          language: memeLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not create meme.');
      setMeme(data as MemeResult);
      onUpdateCompanionState((prev) => recordGameScore(prev, 'meme', 15, data.tag || 'Meme'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setMemeLoading(false);
    }
  };

  useEffect(() => {
    if (!meme || !memeCanvasRef.current) return;
    const canvas = memeCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 800;
    const h = 640;
    canvas.width = w;
    canvas.height = h;

    const palette = MEME_PALETTES[meme.templateMood] || MEME_PALETTES.aurora;
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, palette[0]);
    bg.addColorStop(0.55, palette[1]);
    bg.addColorStop(1, palette[2]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 130, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 38px system-ui, -apple-system, sans-serif';
    wrapCanvasText(ctx, meme.topText.toUpperCase(), w / 2, 128, w - 120, 48);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 34px system-ui, -apple-system, sans-serif';
    wrapCanvasText(ctx, meme.bottomText, w / 2, 430, w - 120, 44);

    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '600 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${meme.tag}  ·  TOKI AI`, w / 2, h - 54);
  }, [meme]);

  const downloadMeme = () => {
    if (!memeCanvasRef.current) return;
    const a = document.createElement('a');
    a.href = memeCanvasRef.current.toDataURL('image/png');
    a.download = `toki-meme-${Date.now()}.png`;
    a.click();
  };

  const runCompatibility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameA.trim() || !nameB.trim()) return;
    setError(null);
    setCompatLoading(true);
    try {
      const res = await fetch('/api/games/compatibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nameA: nameA.trim(),
          nameB: nameB.trim(),
          vibe: compatVibe,
          answers: [],
          language: langParam,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not calculate vibe score.');
      setCompat(data as CompatResult);
      onUpdateCompanionState((prev) =>
        recordGameScore(prev, 'compatibility', 15, `${data.nameA} × ${data.nameB}`)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setCompatLoading(false);
    }
  };

  const totalScore = companionState.gameScores.reduce((sum, g) => sum + g.score, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-[0.02em] text-[#F472B6]">
            {isBn ? 'এন্টারটেইনমেন্ট ও গেমস' : 'Entertainment & Games'}
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white">
            {isBn ? 'টকি ' : 'Play with '}
            <span className="text-[#7C8CFF]">Toki</span>
          </h1>
        </div>
        <div className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#0D111C]/80 px-4 py-2.5 text-sm font-bold text-white tabular-nums">
          <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
          <span>{totalScore} pts</span>
        </div>
      </div>

      {/* Game Selector Tabs */}
      <div className="flex gap-2 overflow-x-auto border-b border-white/[0.07] pb-2">
        {[
          { id: 'tod' as const, label: isBn ? 'ট্রুথ অর ডেয়ার' : 'Truth or Dare', Icon: Flame },
          { id: 'battle' as const, label: isBn ? 'ডেইলি ব্যাটল' : 'Daily Battle', Icon: Swords },
          { id: 'story' as const, label: isBn ? 'এআই স্টোরি' : 'AI Story', Icon: BookOpen },
          { id: 'meme' as const, label: isBn ? 'মিম জেনারেটর' : 'Meme Studio', Icon: SmilePlus },
          { id: 'compat' as const, label: isBn ? 'কম্প্যাটিবিলিটি' : 'Compatibility', Icon: HeartHandshake },
        ].map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setError(null);
              }}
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

      {error && (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </p>
      )}

      {tab === 'tod' && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              value={todType}
              onChange={(e) => setTodType(e.target.value as 'truth' | 'dare' | 'random')}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white"
            >
              <option value="random">{isBn ? 'র‍্যান্ডম (ট্রুথ/ডেয়ার)' : 'Random'}</option>
              <option value="truth">{isBn ? 'ট্রুথ (সত্য)' : 'Truth'}</option>
              <option value="dare">{isBn ? 'ডেয়ার (চ্যালেঞ্জ)' : 'Dare'}</option>
            </select>
            <select
              value={todDiff}
              onChange={(e) => setTodDiff(e.target.value as 'easy' | 'medium' | 'bold')}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white"
            >
              <option value="easy">{isBn ? 'সহজ' : 'Easy'}</option>
              <option value="medium">{isBn ? 'মাঝারি' : 'Medium'}</option>
              <option value="bold">{isBn ? 'বোল্ড (সেফ)' : 'Bold (Safe)'}</option>
            </select>
            <input
              type="text"
              value={todPlayers}
              onChange={(e) => setTodPlayers(e.target.value)}
              placeholder={isBn ? 'প্লেয়ারদের নাম (কমা দিয়ে)' : 'Group names (comma separated)'}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white placeholder:text-[#64748B]"
            />
          </div>

          <button
            type="button"
            disabled={todLoading}
            onClick={() => void runTod()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#7C8CFF] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer disabled:opacity-50"
          >
            {todLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>{isBn ? 'পরবর্তী প্রশ্ন আনো' : 'Spin Next Prompt'}</span>
          </button>

          {todResult && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#F472B6]">
                {todResult.type} · {todResult.player}
              </p>
              <p className="text-lg font-semibold leading-snug text-white">{todResult.prompt}</p>
              {todResult.twist && (
                <p className="text-xs text-[#9AA6BE]">
                  {isBn ? 'টুইস্ট: ' : 'Bonus twist: '}
                  {todResult.twist}
                </p>
              )}
            </div>
          )}
        </motion.section>
      )}

      {tab === 'battle' && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              {(['quiz', 'riddle', 'brain'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setBattleKind(k)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    battleKind === k
                      ? 'border-[#7C8CFF]/50 bg-[#7C8CFF]/15 text-white'
                      : 'border-white/10 text-[#9AA6BE] hover:text-white'
                  }`}
                >
                  {k === 'quiz' ? (isBn ? 'কুইজ' : 'Quiz') : k === 'riddle' ? (isBn ? 'ধাঁধা' : 'Riddle') : isBn ? 'ব্রেইন' : 'Brain'}
                </button>
              ))}
            </div>
            <span className="text-xs font-semibold text-amber-300 tabular-nums">
              {isBn ? `স্ট্রিক: ${battleStreak}` : `Streak: ${battleStreak}`}
            </span>
          </div>

          <button
            type="button"
            disabled={battleLoading}
            onClick={() => void runBattle()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#7C8CFF] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer disabled:opacity-50"
          >
            {battleLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>{battleQ ? (isBn ? 'নতুন প্রশ্ন' : 'Next Challenge') : isBn ? 'ব্যাটল শুরু করো' : 'Start Battle'}</span>
          </button>

          {battleQ && (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7C8CFF]">
                {battleQ.topic}
              </p>
              <p className="text-base font-semibold text-white">{battleQ.question}</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {battleQ.options.map((opt, idx) => {
                  const answered = battlePick !== null;
                  const isCorrect = idx === battleQ.correctIndex;
                  const isPicked = idx === battlePick;
                  let cls = 'border-white/10 bg-[#06070B]/70 text-white/90 hover:border-[#7C8CFF]/50';
                  if (answered && isCorrect) {
                    cls = 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100';
                  } else if (answered && isPicked && !isCorrect) {
                    cls = 'border-rose-400/60 bg-rose-500/15 text-rose-100';
                  }
                  return (
                    <button
                      key={`${idx}-${opt}`}
                      type="button"
                      disabled={answered}
                      onClick={() => handleBattleAnswer(idx)}
                      className={`rounded-xl border px-4 py-3 text-left text-xs font-medium transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {battlePick !== null && (
                <p className="text-xs leading-relaxed text-[#CBD5E1] border-t border-white/[0.06] pt-3">
                  {battleQ.explanation}
                </p>
              )}
            </div>
          )}
        </motion.section>
      )}

      {tab === 'story' && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={storyGenre}
              onChange={(e) => setStoryGenre(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2 text-xs text-white"
            >
              <option value="dhaka-mystery">{isBn ? 'ঢাকা রহস্য' : 'Dhaka Mystery'}</option>
              <option value="sci-fi-2090">{isBn ? 'সাই-ফাই ২০৯০' : 'Sci-Fi 2090'}</option>
              <option value="campus-comedy">{isBn ? 'ক্যাম্পাস কমেডি' : 'Campus Comedy'}</option>
              <option value="sundarbans-adventure">{isBn ? 'সুন্দরবন অ্যাডভেঞ্চার' : 'Sundarbans Quest'}</option>
            </select>
            <button
              type="button"
              disabled={storyLoading}
              onClick={() => void runStory()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C8CFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer disabled:opacity-50"
            >
              {storyLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{story ? (isBn ? 'নতুন গল্প' : 'Restart Story') : isBn ? 'গল্প শুরু করো' : 'Begin Adventure'}</span>
            </button>
          </div>

          {story && (
            <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <h3 className="text-base font-bold text-white">{story.title}</h3>
              <p className="text-sm leading-relaxed text-[#E2E8F0]">{story.currentScene}</p>
              {story.isEnding ? (
                <p className="text-xs font-semibold text-emerald-300">
                  {isBn ? 'গল্প শেষ! +৪০ পয়েন্ট যোগ হয়েছে।' : 'The End! +40 points earned.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 pt-1">
                  {story.choices.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      disabled={storyLoading}
                      onClick={() => void runStory(choice)}
                      className="rounded-xl border border-[#7C8CFF]/35 bg-[#7C8CFF]/10 px-3.5 py-2.5 text-left text-xs font-medium text-white hover:bg-[#7C8CFF]/25 cursor-pointer disabled:opacity-50"
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </motion.section>
      )}

      {tab === 'meme' && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4"
        >
          <form onSubmit={runMeme} className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
            <input
              type="text"
              required
              value={memeTopic}
              onChange={(e) => setMemeTopic(e.target.value)}
              maxLength={160}
              placeholder={isBn ? 'যেমন: সকাল ৮টার ক্লাস আর ট্রাফিক' : 'e.g., 8 AM class + Dhaka traffic'}
              className="sm:col-span-2 rounded-xl border border-white/10 bg-[#06070B] px-3.5 py-2.5 text-xs text-white placeholder:text-[#64748B]"
            />
            <select
              value={memeStyle}
              onChange={(e) => setMemeStyle(e.target.value as typeof memeStyle)}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white"
            >
              <option value="desi">Desi</option>
              <option value="relatable">Relatable</option>
              <option value="roast">Playful Roast</option>
              <option value="wholesome">Wholesome</option>
            </select>
            <select
              value={memeLang}
              onChange={(e) => setMemeLang(e.target.value as typeof memeLang)}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white"
            >
              <option value="banglish">Banglish</option>
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </select>
            <button
              type="submit"
              disabled={memeLoading}
              className="sm:col-span-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[#7C8CFF] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer disabled:opacity-50"
            >
              {memeLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>{isBn ? 'মিম বানাও' : 'Generate Meme Card'}</span>
            </button>
          </form>

          {meme && (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-white/10 max-w-xl mx-auto">
                <canvas ref={memeCanvasRef} className="w-full h-auto block" />
              </div>
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={downloadMeme}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white hover:border-[#7C8CFF]/50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isBn ? 'মিম ডাউনলোড (PNG)' : 'Download Meme PNG'}</span>
                </button>
              </div>
            </div>
          )}
        </motion.section>
      )}

      {tab === 'compat' && (
        <motion.section
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/[0.07] bg-[#0D111C]/80 p-5 space-y-4"
        >
          <form onSubmit={runCompatibility} className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              required
              value={nameA}
              onChange={(e) => setNameA(e.target.value)}
              maxLength={40}
              placeholder={isBn ? 'প্রথম নাম' : 'First name'}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3.5 py-2.5 text-xs text-white placeholder:text-[#64748B]"
            />
            <input
              type="text"
              required
              value={nameB}
              onChange={(e) => setNameB(e.target.value)}
              maxLength={40}
              placeholder={isBn ? 'বন্ধুর নাম' : 'Friend name'}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3.5 py-2.5 text-xs text-white placeholder:text-[#64748B]"
            />
            <select
              value={compatVibe}
              onChange={(e) => setCompatVibe(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#06070B] px-3 py-2.5 text-xs text-white"
            >
              <option value="best-friends">{isBn ? 'বেস্ট ফ্রেন্ডস' : 'Best Friends'}</option>
              <option value="gaming-duo">{isBn ? 'গেমিং ডুও' : 'Gaming Duo'}</option>
              <option value="study-buddies">{isBn ? 'স্টাডি পার্টনার' : 'Study Buddies'}</option>
              <option value="chaos-partners">{isBn ? 'আড্ডা পার্টনার' : 'Adda Partners'}</option>
            </select>
            <button
              type="submit"
              disabled={compatLoading}
              className="sm:col-span-3 inline-flex items-center justify-center gap-2 rounded-xl bg-[#7C8CFF] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#6A7BFF] cursor-pointer disabled:opacity-50"
            >
              {compatLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isBn ? 'ভাইব স্কোর দেখো' : 'Check Friend Vibe'}</span>
            </button>
          </form>

          {compat && (
            <div className="rounded-2xl border border-[#F472B6]/30 bg-gradient-to-br from-[#7C8CFF]/10 via-transparent to-[#F472B6]/10 p-6 space-y-2 text-center">
              <p className="text-xs font-semibold text-[#F472B6]">{compat.duoTitle}</p>
              <p className="font-display text-5xl font-bold text-white tabular-nums">
                {compat.score}%
              </p>
              <p className="text-xs text-[#9AA6BE]">
                {compat.nameA} × {compat.nameB}
              </p>
              <p className="mx-auto max-w-md pt-2 text-sm leading-relaxed text-[#E2E8F0]">
                {compat.reading}
              </p>
              <p className="pt-1 text-xs text-[#7C8CFF]">
                {isBn ? 'আইডিয়া: ' : 'Try together: '}
                {compat.sharedActivity}
              </p>
            </div>
          )}
        </motion.section>
      )}
    </div>
  );
}
