import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  FileJson,
  Info,
  Mic,
  Music2,
  Search,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import type { DifficultyLevel } from '../music/types';
import type { ParsedSongLink } from '../analysis/types';
import { YouTubeSectionPicker, formatMmSs } from './YouTubeSectionPicker';

export type AddSongTab = 'song' | 'audio';

export interface TranscribeMeta {
  title?: string;
  artist?: string;
  difficulty: DifficultyLevel;
  startSec?: number;
  endSec?: number;
}

export interface TranscribeUrlMeta {
  title?: string;
  difficulty: DifficultyLevel;
}

export interface SongSectionRange {
  startSec: number;
  endSec: number;
}

export interface AddSongModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerateFromSongOrLink?: (
    input: string,
    difficulty: DifficultyLevel,
    range?: SongSectionRange,
  ) => Promise<void> | void;
  onTranscribeFile: (file: File, meta: TranscribeMeta) => Promise<void> | void;
  onTranscribeUrl?: (url: string, meta: TranscribeUrlMeta) => Promise<void> | void;
  onImportJson?: (jsonText: string) => Promise<void> | void;
  aiBackendReady?: boolean;
  isBusy?: boolean;
  progress?: number;
  progressStage?: string;
  error?: string | null;
  initialTab?: AddSongTab;
}

const DIFFICULTIES: ReadonlyArray<{ id: DifficultyLevel; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'pro', label: 'Pro' },
];

const AUDIO_EXTENSIONS = /\.(mp3|wav|m4a|ogg|flac)$/i;
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{6,20}$/;
const SPOTIFY_ID_REGEX = /^[A-Za-z0-9]{10,40}$/;
const SPOTIFY_URI_REGEX = /^spotify:track:([A-Za-z0-9]{10,40})$/i;

function tryParseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    if (
      /^(?:www\.|m\.|music\.|open\.)?(?:youtube\.com|youtu\.be|spotify\.com)\//i.test(raw)
    ) {
      try {
        return new URL(`https://${raw}`);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function parseLinkPreview(raw: string): ParsedSongLink | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const spotifyUriMatch = SPOTIFY_URI_REGEX.exec(trimmed);
  if (spotifyUriMatch) {
    const trackId = spotifyUriMatch[1];
    return {
      kind: 'spotify',
      rawInput: trimmed,
      videoOrTrackId: trackId,
      normalizedUrl: `https://open.spotify.com/track/${trackId}`,
      embedUrl: `https://open.spotify.com/embed/track/${trackId}`,
    };
  }

  const url = tryParseUrl(trimmed);
  if (url && (url.protocol === 'http:' || url.protocol === 'https:')) {
    const host = url.hostname.toLowerCase().replace(/^(?:www\.|m\.)/, '');
    const segments = url.pathname.split('/').filter(Boolean);

    if (host === 'youtu.be' && segments[0] && YOUTUBE_ID_REGEX.test(segments[0])) {
      const id = segments[0];
      return {
        kind: 'youtube',
        rawInput: trimmed,
        videoOrTrackId: id,
        normalizedUrl: `https://www.youtube.com/watch?v=${id}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      };
    }

    if (
      host === 'youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      let id: string | null = null;
      if (segments[0] === 'watch' || segments.length === 0) {
        const v = url.searchParams.get('v');
        id = v && YOUTUBE_ID_REGEX.test(v) ? v : null;
      } else if (
        (segments[0] === 'shorts' ||
          segments[0] === 'embed' ||
          segments[0] === 'live') &&
        segments[1] &&
        YOUTUBE_ID_REGEX.test(segments[1])
      ) {
        id = segments[1];
      }
      if (id) {
        return {
          kind: 'youtube',
          rawInput: trimmed,
          videoOrTrackId: id,
          normalizedUrl: `https://www.youtube.com/watch?v=${id}`,
          embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
        };
      }
      return {
        kind: 'youtube',
        rawInput: trimmed,
        normalizedUrl: url.toString(),
      };
    }

    if (host === 'open.spotify.com' || host === 'play.spotify.com') {
      const trackIdx = segments.findIndex((seg) => seg.toLowerCase() === 'track');
      const id = trackIdx !== -1 ? segments[trackIdx + 1] : null;
      if (id && SPOTIFY_ID_REGEX.test(id)) {
        return {
          kind: 'spotify',
          rawInput: trimmed,
          videoOrTrackId: id,
          normalizedUrl: `https://open.spotify.com/track/${id}`,
          embedUrl: `https://open.spotify.com/embed/track/${id}`,
        };
      }
      return {
        kind: 'spotify',
        rawInput: trimmed,
        normalizedUrl: url.toString(),
      };
    }

    if (AUDIO_EXTENSIONS.test(url.pathname)) {
      return {
        kind: 'audio_url',
        rawInput: trimmed,
        normalizedUrl: url.toString(),
      };
    }
  }

  return {
    kind: 'query',
    rawInput: trimmed,
  };
}

function getPlatformChipLabel(kind: ParsedSongLink['kind']): string {
  switch (kind) {
    case 'youtube':
      return 'YouTube';
    case 'spotify':
      return 'Spotify';
    case 'audio_url':
      return 'Direct Audio URL';
    case 'query':
      return 'Song Search';
  }
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AddSongModal({
  isOpen,
  onClose,
  onGenerateFromSongOrLink,
  onTranscribeFile,
  onTranscribeUrl,
  onImportJson,
  aiBackendReady = true,
  isBusy = false,
  progress = 0,
  progressStage = '',
  error = null,
  initialTab = 'song',
}: AddSongModalProps) {
  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<AddSongTab>(initialTab);
  const [songInput, setSongInput] = useState('');
  const [ytStartSec, setYtStartSec] = useState(0);
  const [ytEndSec, setYtEndSec] = useState(45);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number>(0);
  const [audioStartSec, setAudioStartSec] = useState<number>(0);
  const [audioEndSec, setAudioEndSec] = useState<number>(45);
  const [isDragging, setIsDragging] = useState(false);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');

  // Hum / Record state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setLocalError(null);
    }
  }, [isOpen, initialTab]);

  const cleanupRecordingResources = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore already-stopped MediaRecorder errors
        }
      }
      mediaRecorderRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    chunksRef.current = [];
    setIsRecording(false);
  };

  useEffect(() => {
    if (!isOpen) {
      cleanupRecordingResources();
      setSongInput('');
      setYtStartSec(0);
      setYtEndSec(45);
      setSelectedFile(null);
      setAudioDurationSec(0);
      setAudioStartSec(0);
      setAudioEndSec(45);
      setSongTitle('');
      setSongArtist('');
      setRecordSeconds(0);
      setLocalError(null);
    }
    return () => {
      cleanupRecordingResources();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!selectedFile || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      setAudioPreviewUrl(null);
      setAudioDurationSec(0);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setAudioPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selectedFile]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy && !isRecording) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, isRecording, onClose]);

  const parsedLink = useMemo(() => parseLinkPreview(songInput), [songInput]);
  const youtubeVideoId =
    parsedLink?.kind === 'youtube' ? parsedLink.videoOrTrackId ?? null : null;

  useEffect(() => {
    setYtStartSec(0);
    setYtEndSec(45);
  }, [youtubeVideoId]);

  if (!isOpen) return null;

  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const combinedError = localError || error;
  const isLocked = isBusy || isRecording;
  const isDirectAudioUrl = parsedLink?.kind === 'audio_url';
  const isSpotifyEmbed = parsedLink?.kind === 'spotify';

  const handleSongOrLinkSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = songInput.trim();
    if (!trimmed) {
      setLocalError('Enter a song name, YouTube link, or Spotify link first.');
      return;
    }
    setLocalError(null);

    if (isDirectAudioUrl && onTranscribeUrl) {
      const targetUrl = parsedLink?.normalizedUrl ?? trimmed;
      void onTranscribeUrl(targetUrl, { difficulty });
      return;
    }

    if (onGenerateFromSongOrLink) {
      if (youtubeVideoId) {
        void onGenerateFromSongOrLink(trimmed, difficulty, {
          startSec: ytStartSec,
          endSec: ytEndSec,
        });
      } else {
        void onGenerateFromSongOrLink(trimmed, difficulty);
      }
    }
  };

  const handleFilePicked = (file: File | null) => {
    if (!file) return;
    setLocalError(null);
    setSelectedFile(file);
    if (!songTitle.trim()) {
      const cleaned = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setSongTitle(cleaned);
    }
  };

  const handleUploadSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedFile) {
      setLocalError('Please choose an audio file (.mp3, .wav, .m4a, .flac, or .ogg).');
      return;
    }
    setLocalError(null);
    const hasAudioRange =
      audioDurationSec > 5 && audioEndSec > audioStartSec + 2;
    void onTranscribeFile(selectedFile, {
      title: songTitle.trim() || undefined,
      artist: songArtist.trim() || undefined,
      difficulty,
      ...(hasAudioRange ? { startSec: audioStartSec, endSec: audioEndSec } : {}),
    });
  };

  const handleStartRecording = async () => {
    setLocalError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setLocalError(
        'Microphone recording is not supported in this browser. Try uploading an audio file instead.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        cleanupRecordingResources();
        if (blob.size === 0) {
          setLocalError(
            'No audio was captured. Try humming or playing closer to your microphone.',
          );
          return;
        }
        const ext = mimeType.includes('mp4')
          ? 'm4a'
          : mimeType.includes('ogg')
            ? 'ogg'
            : 'webm';
        const recordedFile = new File([blob], `mic-recording.${ext}`, {
          type: mimeType,
        });
        void onTranscribeFile(recordedFile, {
          title: songTitle.trim() || 'Recorded Melody',
          artist: songArtist.trim() || 'Mic Recording',
          difficulty,
        });
      };

      recorder.start();
      setRecordSeconds(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      cleanupRecordingResources();
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone permission was blocked. Allow microphone access in your browser settings and try again.'
          : 'Could not access your microphone. Check device permissions and try again.';
      setLocalError(message);
    }
  };

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
    }
  };

  const handleJsonImportChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onImportJson) return;
    try {
      const text = await file.text();
      setLocalError(null);
      await onImportJson(text);
    } catch {
      setLocalError('Could not read the selected JSON file.');
    }
  };

  const renderDifficultySelector = () => (
    <div className="modal-field">
      <span className="control-label">Difficulty</span>
      <div className="segmented-control" role="group" aria-label="Difficulty level">
        {DIFFICULTIES.map((item) => {
          const active = difficulty === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`segmented-btn${active ? ' is-active' : ''}`}
              aria-pressed={active}
              disabled={isLocked}
              onClick={() => setDifficulty(item.id)}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      className="modal-backdrop no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLocked) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <Music2 size={18} className="modal-title-icon" aria-hidden="true" />
            <h2 id={titleId} className="modal-title">
              Add Any Song
            </h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            disabled={isLocked}
            aria-label="Close Add Song dialog"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-tabs modal-tabs-two" role="tablist" aria-label="Add song method">
          <button
            type="button"
            role="tab"
            className={`modal-tab${activeTab === 'song' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'song'}
            disabled={isRecording}
            onClick={() => {
              setLocalError(null);
              setActiveTab('song');
            }}
          >
            <Search size={15} aria-hidden="true" />
            <span>Song Name or Link</span>
          </button>
          <button
            type="button"
            role="tab"
            className={`modal-tab${activeTab === 'audio' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'audio'}
            onClick={() => {
              setLocalError(null);
              setActiveTab('audio');
            }}
          >
            <Upload size={15} aria-hidden="true" />
            <span>Upload Audio or Hum</span>
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'song' && (
            <form className="modal-form" onSubmit={handleSongOrLinkSubmit}>
              <label className="modal-field">
                <div className="modal-label-row">
                  <span className="control-label">Song Name or Link</span>
                  {parsedLink && (
                    <span
                      className={`platform-chip platform-${parsedLink.kind}`}
                      data-testid="detected-platform-chip"
                    >
                      {getPlatformChipLabel(parsedLink.kind)}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  className="studio-input"
                  placeholder="e.g. The Mountain by Gorillaz, Tum Hi Ho, or YouTube / Spotify link"
                  value={songInput}
                  disabled={isBusy}
                  onChange={(e) => setSongInput(e.target.value)}
                />
              </label>

              {youtubeVideoId ? (
                <YouTubeSectionPicker
                  videoId={youtubeVideoId}
                  startSec={ytStartSec}
                  endSec={ytEndSec}
                  disabled={isBusy}
                  onChangeRange={(s, e) => {
                    setYtStartSec(s);
                    setYtEndSec(e);
                  }}
                />
              ) : (
                parsedLink?.embedUrl && (
                  <div
                    className={`modal-embed-preview${isSpotifyEmbed ? ' is-spotify' : ''}`}
                    data-testid="modal-embed-preview"
                  >
                    <iframe
                      className="modal-embed-iframe"
                      src={parsedLink.embedUrl}
                      title={`${getPlatformChipLabel(parsedLink.kind)} preview player`}
                      allow="encrypted-media; picture-in-picture"
                      loading="lazy"
                      sandbox="allow-scripts allow-same-origin allow-presentation"
                    />
                  </div>
                )
              )}

              {isSpotifyEmbed && (
                <p className="modal-static-note">
                  <Info size={14} aria-hidden="true" />
                  <span>
                    Tip: Paste a YouTube or YouTube Music link to pick an exact timestamp
                    section for direct audio listening.
                  </span>
                </p>
              )}

              {renderDifficultySelector()}

              <div className="modal-actions modal-actions-full">
                <button
                  type="submit"
                  className="btn-primary btn-full"
                  disabled={isBusy || !songInput.trim()}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>
                    {isBusy
                      ? 'Listening & Generating…'
                      : youtubeVideoId
                        ? `Get Sargam for ${formatMmSs(ytStartSec)} – ${formatMmSs(ytEndSec)}`
                        : 'Get Sargam Sheet'}
                  </span>
                </button>
              </div>

              {aiBackendReady === false && (
                <p className="modal-static-note" data-testid="ai-backend-static-note">
                  <Info size={14} aria-hidden="true" />
                  <span>
                    Instant Song &amp; Link AI activates when deployed on Vercel. Upload
                    Audio &amp; Hum work right now!
                  </span>
                </p>
              )}
            </form>
          )}

          {activeTab === 'audio' && (
            <div className="modal-form">
              <form className="modal-form" onSubmit={handleUploadSubmit}>
                <div
                  className={`upload-dropzone${isDragging ? ' is-dragging' : ''}${selectedFile ? ' has-file' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const dropped = e.dataTransfer.files?.[0] ?? null;
                    handleFilePicked(dropped);
                  }}
                  onClick={() => {
                    if (!isLocked) fileInputRef.current?.click();
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="sr-only"
                    aria-label="Choose audio file"
                    accept=".mp3,.wav,.m4a,.flac,.ogg,audio/*"
                    disabled={isLocked}
                    onChange={(e) => handleFilePicked(e.target.files?.[0] ?? null)}
                  />
                  <Upload size={22} className="dropzone-icon" aria-hidden="true" />
                  {selectedFile ? (
                    <div className="dropzone-copy">
                      <strong>{selectedFile.name}</strong>
                      <span>
                        {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to
                        replace
                      </span>
                    </div>
                  ) : (
                    <div className="dropzone-copy">
                      <strong>Drop any full-length song or tap to browse</strong>
                      <span>Supports .mp3, .wav, .m4a, .flac, .ogg</span>
                    </div>
                  )}
                </div>

                {selectedFile && audioPreviewUrl && (
                  <div className="section-picker-card" data-testid="audio-section-picker">
                    <audio
                      controls
                      className="audio-preview-player"
                      src={audioPreviewUrl}
                      onLoadedMetadata={(e) => {
                        const rawDur = e.currentTarget.duration;
                        if (Number.isFinite(rawDur) && rawDur >= 5) {
                          const total = Math.floor(rawDur);
                          setAudioDurationSec(total);
                          setAudioStartSec(0);
                          setAudioEndSec(Math.min(total, total <= 60 ? total : 45));
                        }
                      }}
                    />
                    {audioDurationSec > 5 && (
                      <>
                        <div className="section-picker-header">
                          <span className="section-picker-title">
                            <Clock size={14} aria-hidden="true" />
                            <span>Select Audio Section</span>
                          </span>
                          <span className="section-picker-badge">
                            {formatMmSs(audioStartSec)} – {formatMmSs(audioEndSec)} (
                            {Math.max(5, audioEndSec - audioStartSec)}s)
                          </span>
                        </div>
                        <div className="section-slider-group">
                          <label className="section-slider-row">
                            <span className="section-slider-label">Start</span>
                            <input
                              type="range"
                              className="studio-range"
                              aria-label="Audio section start timestamp"
                              min={0}
                              max={Math.max(0, audioDurationSec - 5)}
                              step={1}
                              value={audioStartSec}
                              disabled={isLocked}
                              onChange={(e) => {
                                const nextStart = Number(e.target.value);
                                setAudioStartSec(nextStart);
                                if (audioEndSec < nextStart + 5) {
                                  setAudioEndSec(Math.min(audioDurationSec, nextStart + 5));
                                } else if (audioEndSec > nextStart + 120) {
                                  setAudioEndSec(Math.min(audioDurationSec, nextStart + 120));
                                }
                              }}
                            />
                            <span className="section-slider-time">
                              {formatMmSs(audioStartSec)}
                            </span>
                          </label>
                          <label className="section-slider-row">
                            <span className="section-slider-label">End</span>
                            <input
                              type="range"
                              className="studio-range"
                              aria-label="Audio section end timestamp"
                              min={Math.min(audioDurationSec, audioStartSec + 5)}
                              max={Math.min(audioDurationSec, audioStartSec + 120)}
                              step={1}
                              value={audioEndSec}
                              disabled={isLocked}
                              onChange={(e) => setAudioEndSec(Number(e.target.value))}
                            />
                            <span className="section-slider-time">
                              {formatMmSs(audioEndSec)}
                            </span>
                          </label>
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div className="modal-field-row">
                  <label className="modal-field">
                    <span className="control-label">Song Title (Optional)</span>
                    <input
                      type="text"
                      className="studio-input"
                      placeholder="e.g. Tum Hi Ho"
                      value={songTitle}
                      disabled={isLocked}
                      onChange={(e) => setSongTitle(e.target.value)}
                    />
                  </label>
                  <label className="modal-field">
                    <span className="control-label">Artist (Optional)</span>
                    <input
                      type="text"
                      className="studio-input"
                      placeholder="e.g. Arijit Singh"
                      value={songArtist}
                      disabled={isLocked}
                      onChange={(e) => setSongArtist(e.target.value)}
                    />
                  </label>
                </div>

                {renderDifficultySelector()}

                <div className="modal-actions modal-actions-full">
                  <button
                    type="submit"
                    className="btn-primary btn-full"
                    disabled={isLocked || !selectedFile}
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    <span>{isBusy ? 'Transcribing…' : 'Convert to Sargam'}</span>
                  </button>
                </div>
              </form>

              <div className="modal-divider" role="separator">
                <span>or</span>
              </div>

              <div className="record-panel">
                <div className="record-header-label">Hum or Sing a Melody</div>
                <div className="record-status-row">
                  <span
                    className={`record-dot${isRecording ? ' is-live' : ''}`}
                    aria-hidden="true"
                  />
                  <span className="record-timer" data-testid="record-timer">
                    {formatDuration(recordSeconds)}
                  </span>
                  <span className="record-hint">
                    {isRecording
                      ? 'Listening… hum, sing, or play clearly'
                      : 'Record a quick melody straight from your microphone'}
                  </span>
                </div>

                <div className="record-actions">
                  {!isRecording ? (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={isBusy}
                      onClick={() => void handleStartRecording()}
                    >
                      <Mic size={15} aria-hidden="true" />
                      <span>Hum or Sing</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={handleStopRecording}
                    >
                      <Square size={15} fill="currentColor" aria-hidden="true" />
                      <span>Stop &amp; Convert</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {(isBusy || clampedProgress > 0) && (
            <div className="modal-progress-box" role="status" aria-live="polite">
              <div className="modal-progress-header">
                <span className="modal-progress-stage">
                  {progressStage || 'Working on your Sargam sheet…'}
                </span>
                <span className="modal-progress-pct">{clampedProgress}%</span>
              </div>
              <div
                className="progress-track"
                role="progressbar"
                aria-valuenow={clampedProgress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="progress-fill"
                  style={{ width: `${clampedProgress}%` }}
                />
              </div>
            </div>
          )}

          {combinedError && (
            <div className="modal-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{combinedError}</span>
            </div>
          )}
        </div>

        {onImportJson && (
          <div className="modal-footer">
            <input
              ref={jsonInputRef}
              type="file"
              className="sr-only"
              accept=".json,application/json"
              aria-label="Import Sargam JSON file"
              onChange={(e) => void handleJsonImportChange(e)}
            />
            <button
              type="button"
              className="btn-ghost-compact"
              disabled={isLocked}
              onClick={() => jsonInputRef.current?.click()}
            >
              <FileJson size={14} aria-hidden="true" />
              <span>Import JSON</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
