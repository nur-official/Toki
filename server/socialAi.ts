import { createInteractionWithQuotaFallback } from './gemini.ts';
import { sanitizePlainText } from './security.ts';
import { getMoodDirective, getPersonalityDirective } from '../src/utils/personalityPrompts.ts';
import type { AiPersonality, UserMood } from '../src/types/toki.ts';

function langInstruction(lang: 'bn' | 'en' | 'banglish'): string {
  if (lang === 'en') return 'Write strictly in natural, lively English with subtle warm Dhaka flair.';
  if (lang === 'banglish') {
    return 'Write strictly in natural Bangladeshi Banglish (Bengali written in Latin script, e.g., "bhai ajker din ta darun jabe").';
  }
  return 'Write strictly in natural colloquial Bengali script (চলিত বাংলা).';
}

function getDhakaDateKey(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
}

export async function generateDailyCompanion(params: {
  language: 'bn' | 'en' | 'banglish';
  personality: AiPersonality;
  mood?: UserMood | null;
  memories?: string[];
}) {
  const safeMemories = (params.memories ?? []).map((m) => sanitizePlainText(m, 160)).filter(Boolean).slice(0, 12);
  const dateKey = getDhakaDateKey();
  const timeGreetingHint = new Date().toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Dhaka',
  });

  const interaction = await createInteractionWithQuotaFallback({
    store: false,
    generation_config: { thinking_level: 'low' },
    system_instruction: `You are "Toki AI" by Zentry Studio, a smart, warm Bangladeshi Gen Z social companion.
${getPersonalityDirective(params.personality)}
${getMoodDirective(params.mood)}
${langInstruction(params.language)}
Safety rule: Never diagnose emotions or medical conditions. Keep every field concise, crisp, authentic, zero markdown, zero emojis.`,
    input: JSON.stringify({
      dhakaDate: dateKey,
      dhakaTime24h: timeGreetingHint,
      userApprovedMemories: safeMemories,
      task: 'Create today\'s Daily Companion briefing: warm greeting matching time of day, grounded daily motivation, 1 surprising fun fact, 1 tiny doable daily challenge, 3 ultra-short conversation starters, and 1 mood-matched activity suggestion.',
    }),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          greeting: { type: 'string' },
          motivation: { type: 'string' },
          fact: { type: 'string' },
          challenge: { type: 'string' },
          starters: { type: 'array', items: { type: 'string' } },
          moodSuggestion: { type: 'string' },
        },
        required: ['greeting', 'motivation', 'fact', 'challenge', 'starters', 'moodSuggestion'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
  return {
    dateKey,
    greeting: sanitizePlainText(parsed.greeting, 240),
    motivation: sanitizePlainText(parsed.motivation, 280),
    fact: sanitizePlainText(parsed.fact, 280),
    challenge: sanitizePlainText(parsed.challenge, 220),
    starters: Array.isArray(parsed.starters)
      ? parsed.starters.map((s) => sanitizePlainText(s, 70)).filter(Boolean).slice(0, 3)
      : [],
    moodSuggestion: sanitizePlainText(parsed.moodSuggestion, 240),
  };
}

export async function generateTruthOrDare(params: {
  type: 'truth' | 'dare' | 'random';
  difficulty: 'easy' | 'medium' | 'bold';
  category: string;
  playerName?: string;
  language: 'bn' | 'en' | 'banglish';
  avoid?: string[];
}) {
  const chosenType =
    params.type === 'random' ? (Math.random() < 0.5 ? 'truth' : 'dare') : params.type;
  const safePlayer = sanitizePlainText(params.playerName, 40);
  const safeCategory = sanitizePlainText(params.category, 40) || 'friends';
  const avoidList = (params.avoid ?? []).map((a) => sanitizePlainText(a, 150)).filter(Boolean).slice(0, 8);

  const interaction = await createInteractionWithQuotaFallback({
    store: false,
    generation_config: { thinking_level: 'minimal' },
    system_instruction: `You are Toki AI hosting a fun, safe, Gen Z Bangladeshi group Truth or Dare round.
${langInstruction(params.language)}
Rules: Keep dares safe, legal, non-harmful, and respectful — never ask for passwords, money, dangerous stunts, or explicit content. Plain text, zero emojis.`,
    input: JSON.stringify({
      type: chosenType,
      difficulty: params.difficulty,
      category: safeCategory,
      player: safePlayer || 'Player',
      avoidRepeating: avoidList,
    }),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          twist: { type: 'string' },
        },
        required: ['prompt', 'twist'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
  return {
    type: chosenType,
    difficulty: params.difficulty,
    category: safeCategory,
    prompt: sanitizePlainText(parsed.prompt, 320),
    twist: sanitizePlainText(parsed.twist, 160),
  };
}

export async function generateDailyBattleQuestion(params: {
  kind: 'quiz' | 'riddle' | 'brain';
  difficulty: 'easy' | 'medium' | 'hard';
  language: 'bn' | 'en' | 'banglish';
  avoid?: string[];
}) {
  const avoidList = (params.avoid ?? []).map((a) => sanitizePlainText(a, 150)).filter(Boolean).slice(0, 8);
  const interaction = await createInteractionWithQuotaFallback({
    store: false,
    generation_config: { thinking_level: 'low' },
    system_instruction: `You are Toki AI running a sharp Daily Battle trivia/riddle challenge for Bangladeshi Gen Z (mix Bangladesh pop culture, science, logic, world fun facts).
${langInstruction(params.language)}
Rules: Provide EXACTLY 4 distinct options and a 0-based correctIndex (0, 1, 2, or 3) that is factually accurate. Zero markdown, zero emojis.`,
    input: JSON.stringify({
      kind: params.kind,
      difficulty: params.difficulty,
      avoidRepeating: avoidList,
    }),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          correctIndex: { type: 'integer' },
          explanation: { type: 'string' },
          topic: { type: 'string' },
        },
        required: ['question', 'options', 'correctIndex', 'explanation', 'topic'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || '{}') as {
    question?: string;
    options?: unknown[];
    correctIndex?: number;
    explanation?: string;
    topic?: string;
  };
  const options = Array.isArray(parsed.options)
    ? parsed.options.map((o) => sanitizePlainText(o, 100)).filter(Boolean).slice(0, 4)
    : [];
  const rawIdx = typeof parsed.correctIndex === 'number' ? Math.floor(parsed.correctIndex) : 0;
  const correctIndex = Math.max(0, Math.min(Math.max(0, options.length - 1), rawIdx));
  return {
    kind: params.kind,
    question: sanitizePlainText(parsed.question, 320),
    options,
    correctIndex,
    explanation: sanitizePlainText(parsed.explanation, 280),
    topic: sanitizePlainText(parsed.topic, 50) || params.kind,
  };
}

export async function generateStoryTurn(params: {
  genre: string;
  history: Array<{ scene: string; choice?: string }>;
  userChoice?: string;
  language: 'bn' | 'en' | 'banglish';
}) {
  const safeGenre = sanitizePlainText(params.genre, 40) || 'dhaka-mystery';
  const safeHistory = params.history.slice(-6).map((h) => ({
    scene: sanitizePlainText(h.scene, 420),
    choice: h.choice ? sanitizePlainText(h.choice, 120) : undefined,
  }));
  const safeChoice = params.userChoice ? sanitizePlainText(params.userChoice, 120) : '';
  const isEndingTurn = safeHistory.length >= 5;

  const interaction = await createInteractionWithQuotaFallback({
    store: false,
    generation_config: { thinking_level: 'low' },
    system_instruction: `You are Toki AI directing an interactive branching story set around Bangladesh & Gen Z life (genre: ${safeGenre}).
${langInstruction(params.language)}
Write vivid, punchy scenes (3–4 short sentences). ${
      isEndingTurn
        ? 'Wrap up the story with a clever, memorable ending and set isEnding=true with empty choices array.'
        : 'Offer 3 distinct, exciting action choices under 8 words each and set isEnding=false.'
    } Zero markdown, zero emojis.`,
    input: JSON.stringify({
      genre: safeGenre,
      history: safeHistory,
      latestUserChoice: safeChoice || '(start the adventure)',
      isEndingTurn,
    }),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          scene: { type: 'string' },
          choices: { type: 'array', items: { type: 'string' } },
          isEnding: { type: 'boolean' },
        },
        required: ['title', 'scene', 'choices', 'isEnding'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || '{}') as {
    title?: string;
    scene?: string;
    choices?: unknown[];
    isEnding?: boolean;
  };
  return {
    title: sanitizePlainText(parsed.title, 80),
    scene: sanitizePlainText(parsed.scene, 750),
    choices: isEndingTurn
      ? []
      : Array.isArray(parsed.choices)
        ? parsed.choices.map((c) => sanitizePlainText(c, 90)).filter(Boolean).slice(0, 3)
        : [],
    isEnding: Boolean(isEndingTurn || parsed.isEnding),
  };
}

export async function generateMemeCaption(params: {
  topic: string;
  style: 'relatable' | 'desi' | 'roast' | 'wholesome';
  language: 'bn' | 'en' | 'banglish';
}) {
  const safeTopic = sanitizePlainText(params.topic, 160);
  const interaction = await createInteractionWithQuotaFallback({
    store: false,
    generation_config: { thinking_level: 'minimal' },
    system_instruction: `You are Toki AI, a legendary Bangladeshi meme writer.
${langInstruction(params.language)}
Create a punchy, hilarious, shareable meme caption pair (topText & bottomText) plus a short footer tag. Keep it clean, witty, and relatable (never hateful or offensive). Zero emojis.`,
    input: JSON.stringify({
      topic: safeTopic,
      style: params.style,
    }),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          topText: { type: 'string' },
          bottomText: { type: 'string' },
          tag: { type: 'string' },
          templateMood: { type: 'string', enum: ['aurora', 'sunset', 'midnight', 'emerald'] },
        },
        required: ['topText', 'bottomText', 'tag', 'templateMood'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
  const mood = parsed.templateMood;
  return {
    topText: sanitizePlainText(parsed.topText, 110),
    bottomText: sanitizePlainText(parsed.bottomText, 110),
    tag: sanitizePlainText(parsed.tag, 40) || 'TOKI MEME',
    templateMood:
      mood === 'sunset' || mood === 'midnight' || mood === 'emerald' ? mood : 'aurora',
  };
}

export async function generateCompatibilityReading(params: {
  nameA: string;
  nameB: string;
  vibe: string;
  answers: string[];
  language: 'bn' | 'en' | 'banglish';
}) {
  const nameA = sanitizePlainText(params.nameA, 40);
  const nameB = sanitizePlainText(params.nameB, 40);
  const vibe = sanitizePlainText(params.vibe, 60) || 'best-friends';
  const answers = params.answers.map((a) => sanitizePlainText(a, 80)).filter(Boolean).slice(0, 6);

  const interaction = await createInteractionWithQuotaFallback({
    store: false,
    generation_config: { thinking_level: 'minimal' },
    system_instruction: `You are Toki AI creating a fun, lighthearted friend compatibility card (for entertainment only).
${langInstruction(params.language)}
Return a playful score between 58 and 99, a catchy duo title, a witty 2-sentence reading, and 1 fun shared activity idea. Zero markdown, zero emojis.`,
    input: JSON.stringify({ nameA, nameB, vibe, quizAnswers: answers }),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          score: { type: 'integer' },
          duoTitle: { type: 'string' },
          reading: { type: 'string' },
          sharedActivity: { type: 'string' },
        },
        required: ['score', 'duoTitle', 'reading', 'sharedActivity'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
  const rawScore = typeof parsed.score === 'number' ? Math.round(parsed.score) : 82;
  return {
    nameA,
    nameB,
    score: Math.max(55, Math.min(99, rawScore)),
    duoTitle: sanitizePlainText(parsed.duoTitle, 60),
    reading: sanitizePlainText(parsed.reading, 300),
    sharedActivity: sanitizePlainText(parsed.sharedActivity, 140),
  };
}
