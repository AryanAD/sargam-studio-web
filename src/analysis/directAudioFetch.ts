const EXTENSION_MIME_MAP: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  webm: 'audio/webm',
};

function inferFilenameFromUrl(url: URL): string {
  const segments = url.pathname.split('/').filter(Boolean);
  const last = segments[segments.length - 1];
  if (last && /\.[a-z0-9]{2,5}$/i.test(last)) {
    try {
      return decodeURIComponent(last);
    } catch {
      return last;
    }
  }
  return 'remote-audio.mp3';
}

function inferMimeType(contentType: string | null, filename: string): string {
  if (contentType) {
    const base = contentType.split(';')[0].trim().toLowerCase();
    if (base.startsWith('audio/')) {
      return base;
    }
  }
  const extMatch = /\.([a-z0-9]+)$/i.exec(filename);
  const ext = extMatch?.[1]?.toLowerCase() ?? '';
  return EXTENSION_MIME_MAP[ext] ?? 'audio/mpeg';
}

/**
 * Fetches a direct audio URL (.mp3/.wav/.m4a/.ogg/.flac) as a standard File
 * ready for transcribeAudioFile(), with clear CORS error handling.
 */
export async function fetchDirectAudioAsFile(urlString: string): Promise<File> {
  const trimmed = urlString.trim();
  if (!trimmed) {
    throw new Error('Please provide a direct audio URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid audio URL: "${trimmed}"`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Direct audio URL must start with http:// or https://.');
  }

  let response: Response;
  try {
    response = await fetch(parsed.toString(), { mode: 'cors' });
  } catch {
    throw new Error(
      'Could not download audio from this URL due to browser CORS restrictions or a network error. Please download the file and upload it directly, or use Tab Audio Capture instead.',
    );
  }

  if (!response.ok) {
    throw new Error(
      `Could not fetch audio URL (HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}).`,
    );
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new Error('The remote audio file is empty.');
  }

  const filename = inferFilenameFromUrl(parsed);
  const mimeType = inferMimeType(response.headers.get('content-type'), filename);
  return new File([buffer], filename, { type: mimeType });
}
