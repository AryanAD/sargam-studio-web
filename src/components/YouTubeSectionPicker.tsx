import { useEffect, useId, useRef, useState } from 'react';
import { Clock, Flag, Pause, Play } from 'lucide-react';

export interface YouTubeSectionPickerProps {
  videoId: string;
  startSec: number;
  endSec: number;
  onChangeRange: (startSec: number, endSec: number) => void;
  disabled?: boolean;
}

interface YTPlayerInstance {
  getDuration?: () => number;
  getCurrentTime?: () => number;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  playVideo?: () => void;
  pauseVideo?: () => void;
  destroy?: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: {
    PLAYING?: number;
    PAUSED?: number;
    ENDED?: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const DEFAULT_DURATION_SEC = 240;
const MIN_CLIP_SEC = 5;
const MAX_CLIP_SEC = 120;

let ytApiPromise: Promise<YTNamespace | null> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<YTNamespace | null>((resolve) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeoutId = window.setTimeout(() => {
      resolve(window.YT?.Player ? window.YT : null);
    }, 5000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      if (typeof prevReady === 'function') {
        try {
          prevReady();
        } catch {
          // Ignore prior callback errors
        }
      }
      resolve(window.YT?.Player ? window.YT : null);
    };

    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        resolve(null);
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function YouTubeSectionPicker({
  videoId,
  startSec,
  endSec,
  onChangeRange,
  disabled = false,
}: YouTubeSectionPickerProps) {
  const startSliderId = useId();
  const endSliderId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const endSecRef = useRef<number>(endSec);
  const onChangeRangeRef = useRef(onChangeRange);

  const [durationSec, setDurationSec] = useState<number>(DEFAULT_DURATION_SEC);
  const [playerReady, setPlayerReady] = useState<boolean>(false);
  const [isPreviewing, setIsPreviewing] = useState<boolean>(false);
  const [useStaticFallback, setUseStaticFallback] = useState<boolean>(false);

  useEffect(() => {
    endSecRef.current = endSec;
  }, [endSec]);

  useEffect(() => {
    onChangeRangeRef.current = onChangeRange;
  }, [onChangeRange]);

  const stopPreviewPolling = () => {
    if (previewTimerRef.current !== null) {
      window.clearInterval(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    setIsPreviewing(false);
  };

  useEffect(() => {
    let cancelled = false;
    setDurationSec(DEFAULT_DURATION_SEC);
    setPlayerReady(false);
    setUseStaticFallback(false);
    stopPreviewPolling();

    const mountPlayer = async () => {
      const YT = await loadYouTubeIframeApi();
      if (cancelled) return;
      if (!YT?.Player || !containerRef.current) {
        setUseStaticFallback(true);
        return;
      }

      containerRef.current.innerHTML = '';
      const hostEl = document.createElement('div');
      hostEl.className = 'yt-player-mount';
      containerRef.current.appendChild(hostEl);

      const syncDurationFromTarget = (target: YTPlayerInstance) => {
        const rawDur = typeof target.getDuration === 'function' ? target.getDuration() : 0;
        if (Number.isFinite(rawDur) && rawDur >= 10) {
          const rounded = Math.floor(rawDur);
          setDurationSec(rounded);
          if (endSecRef.current > rounded) {
            const nextEnd = rounded;
            const nextStart = Math.max(0, Math.min(startSec, nextEnd - MIN_CLIP_SEC));
            onChangeRangeRef.current(nextStart, nextEnd);
          }
        }
      };

      try {
        playerRef.current = new YT.Player(hostEl, {
          videoId,
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              setPlayerReady(true);
              syncDurationFromTarget(event.target);
            },
            onStateChange: (event) => {
              if (cancelled) return;
              syncDurationFromTarget(event.target);
              const playingCode = YT.PlayerState?.PLAYING ?? 1;
              if (event.data !== playingCode) {
                stopPreviewPolling();
              }
            },
          },
        });
      } catch {
        setUseStaticFallback(true);
      }
    };

    void mountPlayer();

    return () => {
      cancelled = true;
      stopPreviewPolling();
      try {
        playerRef.current?.destroy?.();
      } catch {
        // Ignore destroy errors
      }
      playerRef.current = null;
    };
    // Intentionally re-mount only when videoId changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const maxStart = Math.max(0, durationSec - MIN_CLIP_SEC);
  const minEnd = Math.min(durationSec, startSec + MIN_CLIP_SEC);
  const maxEnd = Math.min(durationSec, startSec + MAX_CLIP_SEC);
  const clipLength = Math.max(MIN_CLIP_SEC, endSec - startSec);

  const handleStartChange = (nextStartRaw: number) => {
    const nextStart = Math.max(0, Math.min(maxStart, Math.round(nextStartRaw)));
    let nextEnd = endSec;
    if (nextEnd < nextStart + MIN_CLIP_SEC) {
      nextEnd = Math.min(durationSec, nextStart + MIN_CLIP_SEC);
    } else if (nextEnd > nextStart + MAX_CLIP_SEC) {
      nextEnd = Math.min(durationSec, nextStart + MAX_CLIP_SEC);
    }
    onChangeRange(nextStart, nextEnd);
    if (playerReady) {
      playerRef.current?.seekTo?.(nextStart, true);
    }
  };

  const handleEndChange = (nextEndRaw: number) => {
    const clampedEnd = Math.max(minEnd, Math.min(maxEnd, Math.round(nextEndRaw)));
    onChangeRange(startSec, clampedEnd);
  };

  const handleMarkStart = () => {
    const current = playerRef.current?.getCurrentTime?.();
    if (typeof current !== 'number' || !Number.isFinite(current)) return;
    handleStartChange(Math.floor(current));
  };

  const handleMarkEnd = () => {
    const current = playerRef.current?.getCurrentTime?.();
    if (typeof current !== 'number' || !Number.isFinite(current)) return;
    const rounded = Math.ceil(current);
    if (rounded <= startSec + MIN_CLIP_SEC) {
      const nextStart = Math.max(0, rounded - MIN_CLIP_SEC);
      onChangeRange(nextStart, Math.max(nextStart + MIN_CLIP_SEC, rounded));
      return;
    }
    handleEndChange(rounded);
  };

  const handleTogglePreview = () => {
    const player = playerRef.current;
    if (!player) return;

    if (isPreviewing) {
      player.pauseVideo?.();
      stopPreviewPolling();
      return;
    }

    player.seekTo?.(startSec, true);
    player.playVideo?.();
    setIsPreviewing(true);

    if (previewTimerRef.current !== null) {
      window.clearInterval(previewTimerRef.current);
    }
    previewTimerRef.current = window.setInterval(() => {
      const now = playerRef.current?.getCurrentTime?.();
      if (typeof now === 'number' && Number.isFinite(now) && now >= endSecRef.current) {
        playerRef.current?.pauseVideo?.();
        stopPreviewPolling();
      }
    }, 250);
  };

  return (
    <div className="section-picker-wrap" data-testid="youtube-section-picker">
      <div className="modal-embed-preview" data-testid="modal-embed-preview">
        {useStaticFallback ? (
          <iframe
            className="modal-embed-iframe"
            src={`https://www.youtube-nocookie.com/embed/${videoId}?start=${startSec}&end=${endSec}`}
            title="YouTube preview player"
            allow="encrypted-media; picture-in-picture"
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-presentation"
          />
        ) : (
          <div ref={containerRef} className="yt-player-host" />
        )}
      </div>

      <div className="section-picker-card">
        <div className="section-picker-header">
          <span className="section-picker-title">
            <Clock size={14} aria-hidden="true" />
            <span>Select Song Section</span>
          </span>
          <span className="section-picker-badge" data-testid="section-range-readout">
            {formatMmSs(startSec)} – {formatMmSs(endSec)} ({clipLength}s)
          </span>
        </div>

        <div className="section-slider-group">
          <label className="section-slider-row" htmlFor={startSliderId}>
            <span className="section-slider-label">Start</span>
            <input
              id={startSliderId}
              type="range"
              className="studio-range"
              aria-label="Section start timestamp"
              min={0}
              max={maxStart}
              step={1}
              value={Math.min(startSec, maxStart)}
              disabled={disabled}
              onChange={(e) => handleStartChange(Number(e.target.value))}
            />
            <span className="section-slider-time">{formatMmSs(startSec)}</span>
          </label>

          <label className="section-slider-row" htmlFor={endSliderId}>
            <span className="section-slider-label">End</span>
            <input
              id={endSliderId}
              type="range"
              className="studio-range"
              aria-label="Section end timestamp"
              min={minEnd}
              max={maxEnd}
              step={1}
              value={Math.max(minEnd, Math.min(endSec, maxEnd))}
              disabled={disabled}
              onChange={(e) => handleEndChange(Number(e.target.value))}
            />
            <span className="section-slider-time">{formatMmSs(endSec)}</span>
          </label>
        </div>

        <div className="section-picker-actions">
          <button
            type="button"
            className="btn-ghost-compact"
            disabled={disabled || !playerReady}
            onClick={handleMarkStart}
          >
            <Flag size={13} aria-hidden="true" />
            <span>Mark Start</span>
          </button>
          <button
            type="button"
            className="btn-ghost-compact"
            disabled={disabled || !playerReady}
            onClick={handleMarkEnd}
          >
            <Flag size={13} aria-hidden="true" />
            <span>Mark End</span>
          </button>
          <button
            type="button"
            className="btn-secondary section-preview-btn"
            disabled={disabled || !playerReady}
            onClick={handleTogglePreview}
          >
            {isPreviewing ? (
              <>
                <Pause size={13} aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play size={13} aria-hidden="true" />
                <span>Preview Clip</span>
              </>
            )}
          </button>
        </div>

        <p className="clip-range-hint">
          Works best with standard public YouTube videos (some YouTube Music Art Tracks restrict
          direct audio access and fall back to song metadata).
        </p>
      </div>
    </div>
  );
}
