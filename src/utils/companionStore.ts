import type {
  AiMemoryItem,
  DailyCompanionPayload,
  GameScoreEntry,
  MemoryCategory,
  ScheduledMessageItem,
  SecretNoteItem,
} from '../types/toki';

const STORAGE_KEY = 'toki_ai_companion_store_v1';

export interface CompanionState {
  memories: AiMemoryItem[];
  dailyCache: DailyCompanionPayload | null;
  streakDays: number;
  lastActiveDate: string | null;
  completedChallengeDates: string[];
  gameScores: GameScoreEntry[];
  scheduledMessages: ScheduledMessageItem[];
  secretNotes: SecretNoteItem[];
  totalInteractions: number;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateKey(): string {
  const d = new Date(Date.now() - 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const DEFAULT_STATE: CompanionState = {
  memories: [],
  dailyCache: null,
  streakDays: 0,
  lastActiveDate: null,
  completedChallengeDates: [],
  gameScores: [],
  scheduledMessages: [],
  secretNotes: [],
  totalInteractions: 0,
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function loadCompanionState(): CompanionState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<CompanionState>;
    return {
      memories: Array.isArray(parsed.memories) ? parsed.memories.slice(0, 40) : [],
      dailyCache: parsed.dailyCache ?? null,
      streakDays: typeof parsed.streakDays === 'number' && parsed.streakDays >= 0 ? parsed.streakDays : 0,
      lastActiveDate: typeof parsed.lastActiveDate === 'string' ? parsed.lastActiveDate : null,
      completedChallengeDates: Array.isArray(parsed.completedChallengeDates)
        ? parsed.completedChallengeDates.slice(-60)
        : [],
      gameScores: Array.isArray(parsed.gameScores) ? parsed.gameScores.slice(0, 50) : [],
      scheduledMessages: Array.isArray(parsed.scheduledMessages)
        ? parsed.scheduledMessages.slice(0, 30)
        : [],
      secretNotes: Array.isArray(parsed.secretNotes) ? parsed.secretNotes.slice(0, 40) : [],
      totalInteractions:
        typeof parsed.totalInteractions === 'number' && parsed.totalInteractions >= 0
          ? parsed.totalInteractions
          : 0,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function saveCompanionState(state: CompanionState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function touchDailyStreak(state: CompanionState): CompanionState {
  const today = getTodayDateKey();
  if (state.lastActiveDate === today) {
    return { ...state, totalInteractions: state.totalInteractions + 1 };
  }
  const yesterday = getYesterdayDateKey();
  const nextStreak = state.lastActiveDate === yesterday ? state.streakDays + 1 : 1;
  return {
    ...state,
    streakDays: nextStreak,
    lastActiveDate: today,
    totalInteractions: state.totalInteractions + 1,
  };
}

export function addMemory(
  state: CompanionState,
  category: MemoryCategory,
  content: string
): CompanionState {
  const trimmed = content.trim().slice(0, 180);
  if (!trimmed) return state;
  const item: AiMemoryItem = {
    id: makeId('mem'),
    category,
    content: trimmed,
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    memories: [item, ...state.memories].slice(0, 40),
  };
}

export function removeMemory(state: CompanionState, id: string): CompanionState {
  return {
    ...state,
    memories: state.memories.filter((m) => m.id !== id),
  };
}

export function clearMemories(state: CompanionState): CompanionState {
  return {
    ...state,
    memories: [],
  };
}

export function markDailyChallengeDone(state: CompanionState): CompanionState {
  const today = getTodayDateKey();
  if (state.completedChallengeDates.includes(today)) return state;
  const base = touchDailyStreak(state);
  return {
    ...base,
    completedChallengeDates: [...base.completedChallengeDates, today].slice(-60),
  };
}

export function recordGameScore(
  state: CompanionState,
  game: GameScoreEntry['game'],
  score: number,
  label: string
): CompanionState {
  const entry: GameScoreEntry = {
    id: makeId('game'),
    game,
    score: Math.max(0, Math.round(score)),
    label: label.slice(0, 80),
    playedAt: new Date().toISOString(),
  };
  const next = touchDailyStreak(state);
  return {
    ...next,
    gameScores: [entry, ...next.gameScores].slice(0, 50),
  };
}

export function addScheduledMessage(
  state: CompanionState,
  recipientLabel: string,
  text: string,
  deliverAt: string
): CompanionState {
  const item: ScheduledMessageItem = {
    id: makeId('sch'),
    recipientLabel: recipientLabel.trim().slice(0, 60) || 'Self Note',
    text: text.trim().slice(0, 400),
    deliverAt,
    createdAt: new Date().toISOString(),
    status: 'scheduled',
  };
  return {
    ...state,
    scheduledMessages: [item, ...state.scheduledMessages].slice(0, 30),
  };
}

export function removeScheduledMessage(state: CompanionState, id: string): CompanionState {
  return {
    ...state,
    scheduledMessages: state.scheduledMessages.filter((s) => s.id !== id),
  };
}

export function addSecretNote(state: CompanionState, question: string): CompanionState {
  const clean = question.trim().slice(0, 260);
  if (!clean) return state;
  const item: SecretNoteItem = {
    id: makeId('sec'),
    question: clean,
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    secretNotes: [item, ...state.secretNotes].slice(0, 40),
  };
}

export function toggleReportSecretNote(state: CompanionState, id: string): CompanionState {
  return {
    ...state,
    secretNotes: state.secretNotes.map((n) => (n.id === id ? { ...n, reported: true } : n)),
  };
}

export function removeSecretNote(state: CompanionState, id: string): CompanionState {
  return {
    ...state,
    secretNotes: state.secretNotes.filter((n) => n.id !== id),
  };
}

export function getStreakMilestones(streakDays: number) {
  return [
    { days: 7, unlocked: streakDays >= 7, labelEn: '7-Day Spark', labelBn: '৭ দিনের স্পার্ক' },
    { days: 30, unlocked: streakDays >= 30, labelEn: '30-Day Bond', labelBn: '৩০ দিনের বন্ড' },
    { days: 100, unlocked: streakDays >= 100, labelEn: '100-Day Legend', labelBn: '১০০ দিনের লেজেন্ড' },
  ];
}
