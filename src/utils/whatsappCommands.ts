import { parseVoiceCommand, type VoiceCommand } from './voiceCommands.ts';

export type WhatsAppCommandKind =
  | 'link'
  | 'unlink'
  | 'help'
  | 'status'
  | 'wake'
  | 'voice_command'
  | 'chat';

export interface ParsedWhatsAppMessage {
  kind: WhatsAppCommandKind;
  rawText: string;
  code?: string;
  voiceCommand?: VoiceCommand;
}

const LINK_CODE_RE = /^(?:link|connect|bind|join|verify)\s+(toki-[a-z0-9]{6})$/i;
const BARE_LINK_CODE_RE = /^(toki-[a-z0-9]{6})$/i;
const UNLINK_RE = /^(?:unlink|disconnect|remove\s+whatsapp|logout\s+whatsapp|whatsapp\s+bondho)$/i;
const HELP_RE = /^(?:\/?help|\/?menu|\/?commands?|কি করতে পারো|কমান্ড)$/i;
const STATUS_RE = /^(?:\/?status|now\s+playing|what(?:'?s|\s+is)\s+playing|current\s+song|কি গান বাজছে|স্ট্যাটাস)$/i;
const WAKE_RE = /^(?:\/?wake(?:\s+up)?|hey\s+toki|hi\s+toki|wake\s+toki|জাগো|হেই টকি|হে টকি)[!.]?$/i;

export function normalizePhoneDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const digits = raw.replace(/\D+/g, '');
  if (digits.length < 7 || digits.length > 16) return '';
  return digits;
}

export function maskPhoneNumber(digits: string): string {
  const clean = normalizePhoneDigits(digits);
  if (!clean) return '';
  if (clean.length <= 4) return clean;
  const tail = clean.slice(-4);
  const head = clean.slice(0, Math.min(3, clean.length - 4));
  return `+${head}${'•'.repeat(Math.max(2, clean.length - head.length - 4))}${tail}`;
}

export function isValidLinkCode(code: unknown): code is string {
  return typeof code === 'string' && /^TOKI-[A-Z0-9]{6}$/.test(code.trim().toUpperCase());
}

/**
 * Parses an incoming WhatsApp text message into a structured remote-control command
 * or falls through to normal Toki AI chat.
 */
export function parseWhatsAppCommand(rawText: string): ParsedWhatsAppMessage {
  const text = rawText.trim().slice(0, 1200);
  if (!text) {
    return { kind: 'help', rawText: '' };
  }

  const linkMatch = text.match(LINK_CODE_RE) || text.match(BARE_LINK_CODE_RE);
  if (linkMatch?.[1]) {
    return {
      kind: 'link',
      rawText: text,
      code: linkMatch[1].toUpperCase(),
    };
  }

  if (UNLINK_RE.test(text)) {
    return { kind: 'unlink', rawText: text };
  }

  if (HELP_RE.test(text)) {
    return { kind: 'help', rawText: text };
  }

  if (STATUS_RE.test(text)) {
    return { kind: 'status', rawText: text };
  }

  if (WAKE_RE.test(text)) {
    return { kind: 'wake', rawText: text };
  }

  // Strip optional leading slash for WhatsApp power-users (e.g. "/play lofi", "/pause", "/sleep")
  const candidate = text.startsWith('/') ? text.slice(1).trim() : text;

  // Handle short single-word music shortcuts common in WhatsApp chat
  if (/^(?:next|skip)$/i.test(candidate)) {
    return {
      kind: 'voice_command',
      rawText: text,
      voiceCommand: { type: 'music_next' },
    };
  }
  if (/^(?:prev|previous|back)$/i.test(candidate)) {
    return {
      kind: 'voice_command',
      rawText: text,
      voiceCommand: { type: 'music_previous' },
    };
  }
  if (/^volume\s+(\d{1,3})%?$/i.test(candidate)) {
    const m = candidate.match(/^volume\s+(\d{1,3})%?$/i);
    const level = m ? Number(m[1]) : NaN;
    if (Number.isFinite(level) && level >= 0 && level <= 100) {
      return {
        kind: 'voice_command',
        rawText: text,
        voiceCommand: { type: 'volume_set', level },
      };
    }
  }

  const parsedVoice = parseVoiceCommand(candidate);
  if (parsedVoice) {
    return {
      kind: 'voice_command',
      rawText: text,
      voiceCommand: parsedVoice,
    };
  }

  return { kind: 'chat', rawText: text };
}

export function isMusicOrAudioCommand(cmd?: VoiceCommand): boolean {
  if (!cmd) return false;
  return (
    cmd.type === 'play_music' ||
    cmd.type === 'music_pause' ||
    cmd.type === 'music_resume' ||
    cmd.type === 'music_stop' ||
    cmd.type === 'music_next' ||
    cmd.type === 'music_previous' ||
    cmd.type === 'volume_up' ||
    cmd.type === 'volume_down' ||
    cmd.type === 'volume_set' ||
    cmd.type === 'mute' ||
    cmd.type === 'unmute'
  );
}

export function isSystemControlCommand(cmd?: VoiceCommand): boolean {
  if (!cmd) return false;
  return !isMusicOrAudioCommand(cmd);
}

export function formatWhatsAppHelpMessage(language: 'en' | 'bn'): string {
  if (language === 'bn') {
    return [
      'Toki WhatsApp রিমোট কন্ট্রোল কমান্ড:',
      '• play <গানের নাম> — গান বাজাও',
      '• pause / resume / next / prev / stop music',
      '• volume up / volume down / volume 60 / mute / unmute',
      '• read news / next news / refresh news',
      '• search <বিষয়> — ওয়েব সার্চ',
      '• wake / sleep — Toki জাগাও বা ঘুমাও',
      '• status — এখন কী বাজছে দেখো',
      '• unlink — WhatsApp ডিসকানেক্ট করো',
      'অথবা যেকোনো স্বাভাবিক মেসেজ পাঠাও, Toki উত্তর দেবে!',
    ].join('\n');
  }
  return [
    'Toki WhatsApp Remote Control:',
    '• play <song or artist> — Play music',
    '• pause / resume / next / prev / stop music',
    '• volume up / volume down / volume 60 / mute / unmute',
    '• read news / next news / refresh news',
    '• search <query> — Live web search',
    '• wake / sleep — Wake or sleep Toki',
    '• status — Show current song, volume & state',
    '• unlink — Disconnect WhatsApp',
    'Or just chat naturally and Toki will reply!',
  ].join('\n');
}

export function formatWhatsAppCommandAck(
  cmd: VoiceCommand,
  language: 'en' | 'bn'
): string {
  const bn = language === 'bn';
  switch (cmd.type) {
    case 'play_music':
      return bn ? `🎵 "${cmd.query}" বাজানো হচ্ছে...` : `🎵 Playing "${cmd.query}" on Toki...`;
    case 'music_pause':
      return bn ? '⏸️ গান পজ করা হয়েছে।' : '⏸️ Music paused.';
    case 'music_resume':
      return bn ? '▶️ গান আবার চালু করা হয়েছে।' : '▶️ Music resumed.';
    case 'music_stop':
      return bn ? '⏹️ গান বন্ধ করা হয়েছে।' : '⏹️ Music stopped.';
    case 'music_next':
      return bn ? '⏭️ পরের গানে যাওয়া হচ্ছে।' : '⏭️ Skipping to the next song.';
    case 'music_previous':
      return bn ? '⏮️ আগের গানে ফেরা হচ্ছে।' : '⏮️ Going back to the previous song.';
    case 'volume_up':
      return bn ? '🔊 ভলিউম বাড়ানো হয়েছে।' : '🔊 Volume turned up.';
    case 'volume_down':
      return bn ? '🔉 ভলিউম কমানো হয়েছে।' : '🔉 Volume turned down.';
    case 'volume_set':
      return bn ? `🔊 ভলিউম ${cmd.level}% সেট করা হয়েছে।` : `🔊 Volume set to ${cmd.level}%.`;
    case 'mute':
      return bn ? '🔇 অডিও মিউট করা হয়েছে।' : '🔇 Audio muted.';
    case 'unmute':
      return bn ? '🔊 অডিও আনমিউট করা হয়েছে।' : '🔊 Audio unmuted.';
    case 'play_news':
      return bn ? '📰 আজকের খবর শোনানো হচ্ছে...' : '📰 Starting your news briefing...';
    case 'news_next':
      return bn ? '📰 পরের খবরে যাওয়া হচ্ছে।' : '📰 Moving to the next news headline.';
    case 'refresh_news':
      return bn ? '🔄 খবর রিফ্রেশ করা হচ্ছে...' : '🔄 Refreshing news headlines...';
    case 'web_search':
      return bn ? `🌐 "${cmd.query}" খোঁজা হচ্ছে...` : `🌐 Searching the web for "${cmd.query}"...`;
    case 'sleep':
      return bn ? '😴 ঠিক আছে, Toki ঘুমাতে যাচ্ছে।' : '😴 Got it — Toki is going to sleep.';
    case 'set_language':
      return cmd.language === 'en' ? 'Language switched to English.' : 'ভাষা বাংলায় পরিবর্তন করা হয়েছে।';
    case 'set_mode':
      return bn ? `মোড পরিবর্তন করে ${cmd.mode} করা হয়েছে।` : `Switched mode to ${cmd.mode}.`;
    case 'open_tab':
      return bn ? `${cmd.tab} ট্যাব খোলা হয়েছে।` : `Opened ${cmd.tab} tab.`;
    case 'clear_chat':
      return bn ? 'চ্যাট পরিষ্কার করা হয়েছে।' : 'Cleared chat history.';
    case 'voice_random':
      return bn ? 'Toki-র ভয়েস পরিবর্তন করা হচ্ছে।' : 'Switching Toki voice tone.';
    case 'voice_previous':
      return bn ? 'আগের ভয়েসে ফিরে যাওয়া হচ্ছে।' : 'Restoring previous Toki voice tone.';
    case 'send_message':
      return cmd.message
        ? bn
          ? `📨 ${cmd.recipient}-কে মেসেজ পাঠানো হচ্ছে: "${cmd.message}"`
          : `📨 Sending message to ${cmd.recipient}: "${cmd.message}"`
        : bn
          ? `📨 ${cmd.recipient}-কে মেসেজ পাঠানোর জন্য Toki প্রস্তুত।`
          : `📨 Toki is ready to message ${cmd.recipient}.`;
    default:
      return bn ? '✅ কমান্ড পাঠানো হয়েছে।' : '✅ Command sent to Toki.';
  }
}
