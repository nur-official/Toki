import type { MusicTrack } from '../src/types/toki.ts';
import { sanitizePlainText } from './security.ts';

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX_ENTRIES = 60;
const FETCH_TIMEOUT_MS = 6500;

interface CacheEntry {
  tracks: MusicTrack[];
  expiresAt: number;
}

const musicCache = new Map<string, CacheEntry>();

function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function parseDurationText(raw: string | undefined): number {
  if (!raw || typeof raw !== 'string') return 0;
  const parts = raw.trim().split(':').map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

export function normalizeMusicSearchQuery(rawQuery: string): string {
  const cleaned = sanitizePlainText(rawQuery, 120)
    .replace(/[.!?।,]+$/g, '')
    .trim();

  if (!cleaned) return 'lofi chill full song';
  const lower = cleaned.toLowerCase();

  if (
    lower === 'music' ||
    lower === 'a song' ||
    lower === 'song' ||
    lower === 'some music' ||
    lower === 'anything' ||
    lower === 'gaan' ||
    lower === 'গান' ||
    lower === 'মিউজিক'
  ) {
    return 'top chill hits full song';
  }
  if (lower.includes('bangla') || lower.includes('bengali') || lower.includes('বাংলা')) {
    const withoutKeyword = cleaned.replace(/\b(song|songs|music|gaan)\b/gi, '').trim();
    return withoutKeyword.length >= 3 ? `${withoutKeyword} Bangla song` : 'Bangla hit songs';
  }
  if (lower === 'relaxing' || lower === 'calm' || lower === 'study' || lower === 'sleep') {
    return `${lower} lofi instrumental full`;
  }
  return cleaned;
}

/**
 * Primary full-length music source: searches YouTube for full official songs
 * (Bangla, Hindi, English, anything) and extracts embeddable video IDs + real durations.
 */
async function fetchYoutubeTracks(term: string, limit: number): Promise<MusicTrack[]> {
  const searchTerm = /\b(song|audio|music|lyrics|official|lofi|gaan|গান)\b/i.test(term)
    ? term
    : `${term} official song`;
  const url = new URL('https://www.youtube.com/results');
  url.searchParams.set('search_query', searchTerm);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s);
    if (!match) return [];

    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      shortBylineText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                      thumbnail?: { thumbnails?: Array<{ url?: string }> };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents ?? [];
    const out: MusicTrack[] = [];
    const seenIds = new Set<string>();

    for (const section of sections) {
      const items = section.itemSectionRenderer?.contents ?? [];
      for (const item of items) {
        const v = item.videoRenderer;
        const videoId = v?.videoId?.trim();
        if (!videoId || !/^[a-zA-Z0-9_-]{8,16}$/.test(videoId)) continue;
        if (seenIds.has(videoId)) continue;

        const durationSec = parseDurationText(v?.lengthText?.simpleText);
        // Skip livestreams (0s), tiny clips/shorts (<65s), and multi-hour mixes (>25m)
        if (durationSec < 65 || durationSec > 1500) continue;

        const rawTitle = (v?.title?.runs ?? []).map((r) => r.text ?? '').join('');
        const title = sanitizePlainText(rawTitle, 110);
        if (!title) continue;

        const rawArtist =
          v?.ownerText?.runs?.[0]?.text ?? v?.shortBylineText?.runs?.[0]?.text ?? 'YouTube Music';
        const artist = sanitizePlainText(rawArtist, 80);

        const thumbs = v?.thumbnail?.thumbnails ?? [];
        const bestThumb = thumbs[thumbs.length - 1]?.url ?? thumbs[0]?.url;
        const artworkUrl = isSafeHttpsUrl(bestThumb) ? bestThumb : null;

        seenIds.add(videoId);
        out.push({
          id: `yt-${videoId}`,
          title,
          artist,
          album: '',
          artworkUrl,
          previewUrl: `https://www.youtube.com/watch?v=${videoId}`,
          youtubeVideoId: videoId,
          durationSec,
          source: 'youtube',
        });

        if (out.length >= limit) return out;
      }
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

interface AudiusTrackItem {
  id?: string;
  title?: string;
  duration?: number;
  user?: { name?: string };
  artwork?: { '480x480'?: string; '150x150'?: string };
}

/**
 * Secondary full-length music source: Audius provides direct full-length MP3 streams
 * with zero 30-second cap and no embed restrictions.
 */
async function fetchAudiusTracks(term: string, limit: number): Promise<MusicTrack[]> {
  const url = new URL('https://discoveryprovider.audius.co/v1/tracks/search');
  url.searchParams.set('query', term);
  url.searchParams.set('app_name', 'toki_ai');
  url.searchParams.set('limit', String(limit));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: AudiusTrackItem[] };
    const items = Array.isArray(json.data) ? json.data : [];
    const out: MusicTrack[] = [];

    for (const item of items) {
      if (!item.id || typeof item.id !== 'string') continue;
      const durationSec = Number(item.duration || 0);
      if (!Number.isFinite(durationSec) || durationSec < 45) continue;
      const title = sanitizePlainText(item.title || '', 100);
      const artist = sanitizePlainText(item.user?.name || 'Audius Artist', 80);
      if (!title) continue;
      const artwork = isSafeHttpsUrl(item.artwork?.['480x480'])
        ? item.artwork['480x480']
        : isSafeHttpsUrl(item.artwork?.['150x150'])
          ? item.artwork['150x150']
          : null;

      out.push({
        id: `audius-${item.id}`,
        title,
        artist,
        album: '',
        artworkUrl: artwork,
        previewUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=toki_ai`,
        durationSec: Math.round(durationSec),
        source: 'audius',
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

interface ItunesResultItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
}

async function fetchItunesTracks(term: string, limit: number): Promise<MusicTrack[]> {
  const url = new URL('https://itunes.apple.com/search');
  url.searchParams.set('term', term);
  url.searchParams.set('media', 'music');
  url.searchParams.set('entity', 'song');
  url.searchParams.set('limit', String(limit));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: ItunesResultItem[] };
    const items = Array.isArray(data.results) ? data.results : [];
    const out: MusicTrack[] = [];

    for (const item of items) {
      if (!isSafeHttpsUrl(item.previewUrl)) continue;
      const title = sanitizePlainText(item.trackName || '', 100);
      const artist = sanitizePlainText(item.artistName || 'Unknown Artist', 80);
      if (!title) continue;
      const artwork = isSafeHttpsUrl(item.artworkUrl100)
        ? item.artworkUrl100.replace('100x100bb', '200x200bb')
        : null;
      out.push({
        id: `itunes-${item.trackId ?? out.length}`,
        title,
        artist,
        album: sanitizePlainText(item.collectionName || '', 90),
        artworkUrl: artwork,
        previewUrl: item.previewUrl,
        durationSec: 30,
        source: 'itunes',
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function searchMusicTracks(
  rawQuery: string,
  limit = 10
): Promise<{ query: string; tracks: MusicTrack[]; cached: boolean }> {
  const normalized = normalizeMusicSearchQuery(rawQuery);
  const safeLimit = Math.max(1, Math.min(15, limit));
  const cacheKey = `full-v2|${normalized.toLowerCase()}|${safeLimit}`;

  const hit = musicCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return { query: normalized, tracks: hit.tracks, cached: true };
  }

  // Try YouTube full-length first; fall back to Audius full-length MP3 streams; iTunes last resort
  let tracks = await fetchYoutubeTracks(normalized, safeLimit);
  if (tracks.length === 0) {
    tracks = await fetchAudiusTracks(normalized, safeLimit);
  }
  if (tracks.length === 0) {
    tracks = await fetchItunesTracks(normalized, safeLimit);
  }

  if (tracks.length > 0) {
    if (musicCache.size >= CACHE_MAX_ENTRIES) {
      const oldest = musicCache.keys().next().value;
      if (oldest) musicCache.delete(oldest);
    }
    musicCache.set(cacheKey, { tracks, expiresAt: Date.now() + CACHE_TTL_MS });
  }

  return { query: normalized, tracks, cached: false };
}
