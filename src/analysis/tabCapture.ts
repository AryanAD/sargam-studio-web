export interface TabCaptureOptions {
  maxDurationSec?: number;
  filename?: string;
  signal?: AbortSignal;
  onProgress?: (elapsedSec: number, maxDurationSec: number) => void;
  onReady?: (stopCapture: () => void) => void;
}

const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
] as const;

export function isTabAudioCaptureSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices !== 'undefined' &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function' &&
    typeof MediaRecorder !== 'undefined'
  );
}

function selectAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const mime of PREFERRED_AUDIO_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('mp4')) return 'm4a';
  return 'webm';
}

/**
 * Zero-API-key Browser Tab Audio Capture via standard W3C getDisplayMedia + MediaRecorder.
 * Immediately stops the video track so no screen is recorded, and returns a standard audio File
 * ready for transcribeAudioFile().
 */
export async function captureTabAudioToFile(
  options: TabCaptureOptions = {},
): Promise<File> {
  if (!isTabAudioCaptureSupported()) {
    throw new Error(
      'Browser Tab Audio Capture is not supported in this browser. Please use Chrome, Edge, or Brave on desktop, or upload an audio file instead.',
    );
  }

  const maxDurationSec = Math.max(1, Math.min(180, options.maxDurationSec ?? 60));

  let displayStream: MediaStream;
  try {
    displayStream = await navigator.mediaDevices.getDisplayMedia({
      audio: true,
      video: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Tab audio capture was cancelled or denied: ${message}`);
  }

  const audioTracks = displayStream.getAudioTracks();
  if (audioTracks.length === 0) {
    for (const track of displayStream.getTracks()) {
      track.stop();
    }
    throw new Error(
      'No tab audio was shared. Please tick the "Share tab audio" checkbox in the browser picker and try again.',
    );
  }

  // Stop video tracks immediately so no screen is recorded
  for (const videoTrack of displayStream.getVideoTracks()) {
    videoTrack.stop();
    displayStream.removeTrack(videoTrack);
  }

  const audioOnlyStream = new MediaStream(audioTracks);
  const mimeType = selectAudioMimeType();
  const recorder = mimeType
    ? new MediaRecorder(audioOnlyStream, { mimeType })
    : new MediaRecorder(audioOnlyStream);

  return new Promise<File>((resolve, reject) => {
    const chunks: BlobPart[] = [];
    const startedAt = Date.now();
    let settled = false;

    const cleanup = () => {
      clearInterval(progressTimer);
      clearTimeout(maxTimer);
      options.signal?.removeEventListener('abort', handleAbort);
      for (const track of audioOnlyStream.getTracks()) {
        track.onended = null;
        track.stop();
      }
    };

    const stopCapture = () => {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Recorder already stopped
        }
      }
    };

    const handleAbort = () => {
      stopCapture();
    };

    const progressTimer = setInterval(() => {
      const elapsedSec = Math.min(maxDurationSec, (Date.now() - startedAt) / 1000);
      options.onProgress?.(elapsedSec, maxDurationSec);
    }, 250);

    const maxTimer = setTimeout(() => {
      stopCapture();
    }, maxDurationSec * 1000);

    if (options.signal) {
      if (options.signal.aborted) {
        cleanup();
        reject(new Error('Tab audio capture was aborted before recording started.'));
        return;
      }
      options.signal.addEventListener('abort', handleAbort, { once: true });
    }

    for (const track of audioTracks) {
      track.onended = () => {
        stopCapture();
      };
    }

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Recording tab audio failed unexpectedly.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();

      const finalMime = recorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type: finalMime });
      if (blob.size === 0) {
        reject(
          new Error(
            'Captured audio was empty. Make sure audio is playing in the shared tab before stopping.',
          ),
        );
        return;
      }

      const ext = extensionForMime(finalMime);
      const filename = options.filename?.trim() || `tab-capture.${ext}`;
      const file = new File([blob], filename, { type: finalMime });
      options.onProgress?.(
        Math.min(maxDurationSec, (Date.now() - startedAt) / 1000),
        maxDurationSec,
      );
      resolve(file);
    };

    recorder.start(250);
    options.onReady?.(stopCapture);
  });
}
