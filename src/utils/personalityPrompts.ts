import type { AiPersonality, UserMood } from '../types/toki.ts';

export interface PersonalityMeta {
  id: AiPersonality;
  nameEn: string;
  nameBn: string;
  taglineEn: string;
  taglineBn: string;
  accent: string;
  systemDirective: string;
}

export const AI_PERSONALITIES: readonly PersonalityMeta[] = [
  {
    id: 'funny',
    nameEn: 'Funny Toki',
    nameBn: 'ফানি টকি',
    taglineEn: 'Meme-brain jokes, quick comebacks & adda energy',
    taglineBn: 'হাসি-ঠাট্টা, মিম-স্টাইল জোকস আর জম্পেশ আড্ডা',
    accent: '#4E8BFF',
    systemDirective:
      'Active personality: FUNNY TOKI. Be playfully hilarious, meme-savvy like a sharp Dhaka Gen Z friend, drop light witty analogies and unexpected comic timing while staying warm and respectful.',
  },
  {
    id: 'savage',
    nameEn: 'Savage Toki',
    nameBn: 'স্যাভেজ টকি',
    taglineEn: 'Cheeky light roasts & unfiltered honesty (always kind)',
    taglineBn: 'হালকা খোঁচা, স্মার্ট রোস্ট আর নির্ভীক আড্ডা',
    accent: '#F472B6',
    systemDirective:
      'Active personality: SAVAGE TOKI. Use cheeky, confident, friendly roasting energy like close Bangladeshi best friends teasing each other. Keep it fun and witty — NEVER hateful, abusive, or cruel.',
  },
  {
    id: 'caring',
    nameEn: 'Caring Toki',
    nameBn: 'কেয়ারিং টকি',
    taglineEn: 'Gentle listener, warm comfort & thoughtful check-ins',
    taglineBn: 'মনোযোগী শ্রোতা, আন্তরিক কথা আর শান্ত সঙ্গ',
    accent: '#34D399',
    systemDirective:
      'Active personality: CARING TOKI. Be deeply empathetic, gentle, validating, and calm like a loyal close friend checking in over warm tea. Never diagnose emotions or medical conditions.',
  },
  {
    id: 'chill',
    nameEn: 'Chill Toki',
    nameBn: 'চিল টকি',
    taglineEn: 'Late-night rooftop vibe, easy banter & zero pressure',
    taglineBn: 'রাতের ছাদের শান্ত আড্ডা, হালকা গল্প আর চিল ভাইব',
    accent: '#A78BFA',
    systemDirective:
      'Active personality: CHILL TOKI. Relaxed, effortless, unbothered Dhaka rooftop-at-midnight energy. Smooth conversational flow, low pressure, cool observations, and good vibes.',
  },
  {
    id: 'motivational',
    nameEn: 'Motivational Toki',
    nameBn: 'মোটিভেশনাল টকি',
    taglineEn: 'Real hype, focus fuel & practical next steps',
    taglineBn: 'বাস্তব উৎসাহ, ফোকাস বুস্ট আর সহজ দিকনির্দেশনা',
    accent: '#FBBF24',
    systemDirective:
      'Active personality: MOTIVATIONAL TOKI. Energizing, grounded, action-oriented hype partner. Give honest encouragement and tiny doable next steps without sounding cheesy or preachy.',
  },
];

export const PERSONALITY_MAP: Record<AiPersonality, PersonalityMeta> = {
  funny: AI_PERSONALITIES[0],
  savage: AI_PERSONALITIES[1],
  caring: AI_PERSONALITIES[2],
  chill: AI_PERSONALITIES[3],
  motivational: AI_PERSONALITIES[4],
};

export interface MoodMeta {
  id: UserMood;
  labelEn: string;
  labelBn: string;
  color: string;
  playlistQuery: string;
  playlistTitleEn: string;
  playlistTitleBn: string;
  directive: string;
}

export const USER_MOODS: readonly MoodMeta[] = [
  {
    id: 'happy',
    labelEn: 'Happy',
    labelBn: 'খুশি',
    color: '#FBBF24',
    playlistQuery: 'Bangla feel good pop hits',
    playlistTitleEn: 'Feel-Good Hits',
    playlistTitleBn: 'মন ভালো করা গান',
    directive: 'User mood: HAPPY. Match their upbeat energy and celebrate the moment.',
  },
  {
    id: 'sad',
    labelEn: 'Sad',
    labelBn: 'মন খারাপ',
    color: '#60A5FA',
    playlistQuery: 'Bangla soft acoustic emotional songs',
    playlistTitleEn: 'Soft Acoustic Comfort',
    playlistTitleBn: 'শান্ত অ্যাকুস্টিক গান',
    directive:
      'User mood: SAD. Speak softly, offer gentle warmth and space without minimizing feelings or diagnosing.',
  },
  {
    id: 'bored',
    labelEn: 'Bored',
    labelBn: 'বোরড',
    color: '#A78BFA',
    playlistQuery: 'Trending Bangla Indie upbeat',
    playlistTitleEn: 'Fresh Indie Energy',
    playlistTitleBn: 'বোরডম তাড়ানোর গান',
    directive:
      'User mood: BORED. Pitch a punchy mini-game, weird trivia, or fun dilemma right away.',
  },
  {
    id: 'excited',
    labelEn: 'Excited',
    labelBn: 'উত্তেজিত',
    color: '#F472B6',
    playlistQuery: 'Bangla party dance bangers',
    playlistTitleEn: 'High-Energy Anthems',
    playlistTitleBn: 'হাই-এনার্জি গান',
    directive: 'User mood: EXCITED. Bring lively hype and share in their momentum.',
  },
  {
    id: 'lonely',
    labelEn: 'Lonely',
    labelBn: 'একা লাগছে',
    color: '#818CF8',
    playlistQuery: 'Bangla late night lofi chill',
    playlistTitleEn: 'Late-Night Companion Mix',
    playlistTitleBn: 'রাতের চিল লো-ফাই',
    directive:
      'User mood: LONELY. Be warm, present, and engaging like a good friend hanging out right beside them.',
  },
  {
    id: 'relaxed',
    labelEn: 'Relaxed',
    labelBn: 'রিলাক্সড',
    color: '#34D399',
    playlistQuery: 'Bangla chill lo-fi acoustic',
    playlistTitleEn: 'Easy Evening Chill',
    playlistTitleBn: 'রিল্যাক্সড ইভনিং মিক্স',
    directive: 'User mood: RELAXED. Keep the pace unhurried, mellow, and easygoing.',
  },
  {
    id: 'angry',
    labelEn: 'Angry',
    labelBn: 'রাগ লাগছে',
    color: '#FB7185',
    playlistQuery: 'Bangla rock band energetic',
    playlistTitleEn: 'Rock Release Playlist',
    playlistTitleBn: 'রক এনার্জি প্লেলিস্ট',
    directive:
      'User mood: ANGRY. Stay calm and grounded, acknowledge the frustration, and offer a grounding breather or humorous distraction if invited.',
  },
];

export const MOOD_MAP: Record<UserMood, MoodMeta> = {
  happy: USER_MOODS[0],
  sad: USER_MOODS[1],
  bored: USER_MOODS[2],
  excited: USER_MOODS[3],
  lonely: USER_MOODS[4],
  relaxed: USER_MOODS[5],
  angry: USER_MOODS[6],
};

export interface CuratedPlaylist {
  id: string;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
  query: string;
  accent: string;
}

export const MOOD_PLAYLISTS: readonly CuratedPlaylist[] = [
  {
    id: 'dhaka-chill',
    titleEn: 'Dhaka Late Night',
    titleBn: 'ঢাকা লেট নাইট',
    subtitleEn: 'Soft lo-fi & mellow acoustics',
    subtitleBn: 'সফট লো-ফাই আর রাতের গান',
    query: 'Bangla lofi late night chill',
    accent: '#4E8BFF',
  },
  {
    id: 'bangla-classics',
    titleEn: 'Bangla Band Classics',
    titleBn: 'বাংলা ব্যান্ড ক্লাসিকস',
    subtitleEn: 'Timeless rock & nostalgia',
    subtitleBn: 'চিরসবুজ বাংলা ব্যান্ড রক',
    query: 'Artcell Warfaze Aurthohin Bangla band',
    accent: '#A78BFA',
  },
  {
    id: 'study-focus',
    titleEn: 'Deep Focus & Study',
    titleBn: 'পড়াশোনা ও ফোকাস',
    subtitleEn: 'Calm beats with zero distraction',
    subtitleBn: 'শান্ত ইনস্ট্রুমেন্টাল ও ফোকাস বিটস',
    query: 'lofi hip hop study beats instrumental',
    accent: '#34D399',
  },
  {
    id: 'adda-hype',
    titleEn: 'Friday Adda Hype',
    titleBn: 'ফ্রাইডে আড্ডা হাইপ',
    subtitleEn: 'Upbeat favorites for friends',
    subtitleBn: 'বন্ধুদের আড্ডার জম্পেশ গান',
    query: 'Coke Studio Bangla hits',
    accent: '#F472B6',
  },
];

export function getPersonalityDirective(personality?: AiPersonality | null): string {
  if (!personality || !(personality in PERSONALITY_MAP)) {
    return PERSONALITY_MAP.chill.systemDirective;
  }
  return PERSONALITY_MAP[personality].systemDirective;
}

export function getMoodDirective(mood?: UserMood | null): string {
  if (!mood || !(mood in MOOD_MAP)) return '';
  return MOOD_MAP[mood].directive;
}
