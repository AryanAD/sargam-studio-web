export interface ResolvedSongMeta {
  title: string;
  artist: string;
  embedUrl?: string;
  platform?: 'youtube' | 'spotify';
  sourceUrl?: string;
  oembedResolved: boolean;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{6,20}$/;
const SPOTIFY_ID_REGEX = /^[A-Za-z0-9]{10,40}$/;
const SPOTIFY_URI_REGEX = /^spotify:track:([A-Za-z0-9]{10,40})$/i;
const OEMBED_TIMEOUT_MS = 5000;

function tryParseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    if (/^(?:www\.|m\.|music\.|open\.)?(?:youtube\.com|youtu\.be|spotify\.com)\//i.test(raw)) {
      try {
        return new URL(`https://${raw}`);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractYouTubeId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^(?:www\.|m\.)/, '');
  const segments = url.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be') {
    const id = segments[0];
    return id && YOUTUBE_ID_REGEX.test(id) ? id : null;
  }

  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    if (segments[0] === 'watch' || segments.length === 0) {
      const v = url.searchParams.get('v');
      return v && YOUTUBE_ID_REGEX.test(v) ? v : null;
    }

    if (
      (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') &&
      segments[1] &&
      YOUTUBE_ID_REGEX.test(segments[1])
    ) {
      return segments[1];
    }
  }

  return null;
}

function extractSpotifyTrackId(url: URL): string | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'open.spotify.com' && host !== 'play.spotify.com') {
    return null;
  }

  const segments = url.pathname.split('/').filter(Boolean);
  const trackIdx = segments.findIndex((seg) => seg.toLowerCase() === 'track');
  if (trackIdx !== -1 && segments[trackIdx + 1]) {
    const id = segments[trackIdx + 1];
    return SPOTIFY_ID_REGEX.test(id) ? id : null;
  }

  return null;
}

function splitTitleAndArtist(rawTitle: string, fallbackArtist = ''): { title: string; artist: string } {
  const cleaned = rawTitle.trim();
  if (fallbackArtist.trim()) {
    return { title: cleaned, artist: fallbackArtist.trim() };
  }

  const byMatch = /^(.+?)\s+by\s+(.+)$/i.exec(cleaned);
  if (byMatch) {
    return { title: byMatch[1].trim(), artist: byMatch[2].trim() };
  }

  const dashMatch = /^(.+?)\s+[-–—]\s+(.+)$/.exec(cleaned);
  if (dashMatch) {
    return { title: dashMatch[2].trim(), artist: dashMatch[1].trim() };
  }

  return { title: cleaned, artist: '' };
}

async function fetchJsonWithTimeout(url: string, timeoutMs = OEMBED_TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!resp.ok) {
      return null;
    }
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveSongMetadata(rawInput: string): Promise<ResolvedSongMeta> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { title: 'Untitled Song', artist: '', oembedResolved: false };
  }

  let platform: 'youtube' | 'spotify' | undefined;
  let canonicalUrl: string | undefined;
  let embedUrl: string | undefined;
  let oembedEndpoint: string | undefined;

  const spotifyUriMatch = SPOTIFY_URI_REGEX.exec(trimmed);
  if (spotifyUriMatch) {
    const trackId = spotifyUriMatch[1];
    platform = 'spotify';
    canonicalUrl = `https://open.spotify.com/track/${trackId}`;
    embedUrl = `https://open.spotify.com/embed/track/${trackId}`;
    oembedEndpoint = `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
  } else {
    const url = tryParseUrl(trimmed);
    if (url && (url.protocol === 'http:' || url.protocol === 'https:')) {
      const ytId = extractYouTubeId(url);
      if (ytId) {
        platform = 'youtube';
        canonicalUrl = `https://www.youtube.com/watch?v=${ytId}`;
        embedUrl = `https://www.youtube-nocookie.com/embed/${ytId}`;
        oembedEndpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
      } else {
        const spotifyId = extractSpotifyTrackId(url);
        if (spotifyId) {
          platform = 'spotify';
          canonicalUrl = `https://open.spotify.com/track/${spotifyId}`;
          embedUrl = `https://open.spotify.com/embed/track/${spotifyId}`;
          oembedEndpoint = `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
        }
      }
    }
  }

  if (oembedEndpoint && platform && canonicalUrl) {
    const data = await fetchJsonWithTimeout(oembedEndpoint);
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const record = data as Record<string, unknown>;
      const rawTitle = typeof record.title === 'string' ? record.title.trim() : '';
      const rawAuthor = typeof record.author_name === 'string' ? record.author_name.trim() : '';
      if (rawTitle) {
        const parsed = splitTitleAndArtist(rawTitle, rawAuthor);
        return {
          title: parsed.title,
          artist: parsed.artist || (platform === 'spotify' ? 'Spotify Track' : 'YouTube'),
          embedUrl,
          platform,
          sourceUrl: canonicalUrl,
          oembedResolved: true,
        };
      }
    }

    return {
      title: trimmed,
      artist: platform === 'spotify' ? 'Spotify Track' : 'YouTube',
      embedUrl,
      platform,
      sourceUrl: canonicalUrl,
      oembedResolved: false,
    };
  }

  const parsedQuery = splitTitleAndArtist(trimmed);
  return {
    title: parsedQuery.title || trimmed,
    artist: parsedQuery.artist,
    oembedResolved: false,
  };
}
