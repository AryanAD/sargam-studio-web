import type { ParsedSongLink } from './types';

const AUDIO_EXTENSIONS = /\.(mp3|wav|m4a|ogg|flac)$/i;
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{6,20}$/;
const SPOTIFY_ID_REGEX = /^[A-Za-z0-9]{10,40}$/;
const SPOTIFY_URI_REGEX = /^spotify:track:([A-Za-z0-9]{10,40})$/i;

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

export function parseSongLink(input: string): ParsedSongLink {
  const trimmed = input.trim();
  if (!trimmed) {
    return { kind: 'query', rawInput: input };
  }

  const spotifyUriMatch = SPOTIFY_URI_REGEX.exec(trimmed);
  if (spotifyUriMatch) {
    const trackId = spotifyUriMatch[1];
    return {
      kind: 'spotify',
      rawInput: input,
      videoOrTrackId: trackId,
      normalizedUrl: `https://open.spotify.com/track/${trackId}`,
      embedUrl: `https://open.spotify.com/embed/track/${trackId}`,
    };
  }

  const url = tryParseUrl(trimmed);
  if (url && (url.protocol === 'http:' || url.protocol === 'https:')) {
    const ytId = extractYouTubeId(url);
    if (ytId) {
      return {
        kind: 'youtube',
        rawInput: input,
        videoOrTrackId: ytId,
        normalizedUrl: `https://www.youtube.com/watch?v=${ytId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}`,
      };
    }

    const spotifyId = extractSpotifyTrackId(url);
    if (spotifyId) {
      return {
        kind: 'spotify',
        rawInput: input,
        videoOrTrackId: spotifyId,
        normalizedUrl: `https://open.spotify.com/track/${spotifyId}`,
        embedUrl: `https://open.spotify.com/embed/track/${spotifyId}`,
      };
    }

    if (AUDIO_EXTENSIONS.test(url.pathname)) {
      return {
        kind: 'audio_url',
        rawInput: input,
        normalizedUrl: url.toString(),
      };
    }
  }

  return {
    kind: 'query',
    rawInput: input,
  };
}
