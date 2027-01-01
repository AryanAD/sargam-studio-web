import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FileJson,
  Globe,
  Link2,
  Mic,
  MonitorPlay,
  Music2,
  Sliders,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import type { DifficultyLevel } from '../music/types';
import type { ParsedSongLink } from '../analysis/types';

export type AddSongTab = 'upload' | 'record' | 'link';

export interface TranscribeMeta {
  title?: string;
  artist?: string;
  difficulty: DifficultyLevel;
  startSec?: number;
  endSec?: number;
  usePolyphonicSeparation?: boolean;
}

export interface TabCaptureMeta {
  title?: string;
  difficulty: DifficultyLevel;
  embedUrl?: string;
  sourceUrl?: string;
  sourcePlatform?: 'youtube' | 'spotify' | 'audio_url' | 'mic';
}

export interface TranscribeUrlMeta {
  title?: string;
  difficulty: DifficultyLevel;
}

export interface AddSongModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTranscribeFile: (file: File, meta: TranscribeMeta) => Promise<void> | void;
  onCaptureTabAudio?: (meta: TabCaptureMeta) => Promise<void> | void;
  onStopTabCapture?: () => void;
  isCapturingTab?: boolean;
  tabCaptureSupported?: boolean;
  onTranscribeUrl?: (url: string, meta: TranscribeUrlMeta) => Promise<void> | void;
  onImportJson?: (jsonText: string) => Promise<void> | void;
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

    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      let id: string | null = null;
      if (segments[0] === 'watch' || segments.length === 0) {
        const v = url.searchParams.get('v');
        id = v && YOUTUBE_ID_REGEX.test(v) ? v : null;
      } else if (
        (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live') &&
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
      return 'Song Query';
  }
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function parseOptionalSeconds(raw: string): number | undefined | 'invalid' {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return 'invalid';
  return num;
}

export function AddSongModal({
  isOpen,
  onClose,
  onTranscribeFile,
  onCaptureTabAudio,
  onStopTabCapture,
  isCapturingTab = false,
  tabCaptureSupported,
  onTranscribeUrl,
  onImportJson,
  isBusy = false,
  progress = 0,
  progressStage = '',
  error = null,
  initialTab = 'upload',
}: AddSongModalProps) {
  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<AddSongTab>(initialTab);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [startSecInput, setStartSecInput] = useState('');
  const [endSecInput, setEndSecInput] = useState('');
  const [usePolyphonicSeparation, setUsePolyphonicSeparation] = useState(true);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');

  // Link / Tab Audio state
  const [linkInput, setLinkInput] = useState('');
  const [tabCaptureSeconds, setTabCaptureSeconds] = useState(0);

  // Hum / Record state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const canCaptureTab =
    tabCaptureSupported ??
    (typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getDisplayMedia === 'function');

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setLocalError(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isCapturingTab) {
      setTabCaptureSeconds(0);
      return;
    }
    setTabCaptureSeconds(0);
    const id = window.setInterval(() => {
      setTabCaptureSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isCapturingTab]);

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
      setSelectedFile(null);
      setSongTitle('');
      setSongArtist('');
      setStartSecInput('');
      setEndSecInput('');
      setUsePolyphonicSeparation(true);
      setLinkInput('');
      setRecordSeconds(0);
      setTabCaptureSeconds(0);
      setLocalError(null);
    }
    return () => {
      cleanupRecordingResources();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy && !isCapturingTab) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, isCapturingTab, onClose]);

  const parsedLink = useMemo(() => parseLinkPreview(linkInput), [linkInput]);

  if (!isOpen) return null;

  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const combinedError = localError || error;
  const isLocked = isBusy || isCapturingTab;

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
      setLocalError('Please select an audio file (.mp3, .wav, .m4a, .flac, or .ogg).');
      return;
    }

    const startSec = parseOptionalSeconds(startSecInput);
    const endSec = parseOptionalSeconds(endSecInput);
    if (startSec === 'invalid' || endSec === 'invalid') {
      setLocalError('Clip range values must be valid non-negative numbers in seconds.');
      return;
    }
    if (startSec !== undefined && endSec !== undefined && endSec <= startSec) {
      setLocalError('End time must be greater than start time.');
      return;
    }

    setLocalError(null);
    const meta: TranscribeMeta = {
      title: songTitle.trim() || undefined,
      artist: songArtist.trim() || undefined,
      difficulty,
      usePolyphonicSeparation,
    };
    if (startSec !== undefined) meta.startSec = startSec;
    if (endSec !== undefined) meta.endSec = endSec;

    void onTranscribeFile(selectedFile, meta);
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
          setLocalError('No audio was captured. Please try humming or playing closer to the mic.');
          return;
        }
        const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const recordedFile = new File([blob], `mic-recording.${ext}`, { type: mimeType });
        void onTranscribeFile(recordedFile, {
          title: songTitle.trim() || 'Recorded Melody',
          artist: songArtist.trim() || 'Mic Recording',
          difficulty,
          usePolyphonicSeparation: false,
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
          : 'Could not access your microphone. Please check device permissions and try again.';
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

  const handleStartTabCapture = () => {
    if (!onCaptureTabAudio) return;
    setLocalError(null);
    const sourcePlatform =
      parsedLink?.kind === 'youtube' ||
      parsedLink?.kind === 'spotify' ||
      parsedLink?.kind === 'audio_url'
        ? parsedLink.kind
        : undefined;

    void onCaptureTabAudio({
      title: songTitle.trim() || undefined,
      difficulty,
      embedUrl: parsedLink?.embedUrl,
      sourceUrl: parsedLink?.normalizedUrl,
      sourcePlatform,
    });
  };

  const handleTranscribeUrlClick = () => {
    if (!onTranscribeUrl) return;
    const targetUrl = parsedLink?.normalizedUrl ?? linkInput.trim();
    if (!targetUrl) {
      setLocalError('Paste a direct .mp3, .wav, .m4a, .ogg, or .flac URL first.');
      return;
    }
    setLocalError(null);
    void onTranscribeUrl(targetUrl, {
      title: songTitle.trim() || undefined,
      difficulty,
    });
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
      <div className="segmented-control" role="group" aria-label="Transcription difficulty">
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

  const isDirectAudioUrl = parsedLink?.kind === 'audio_url';
  const isSpotifyEmbed = parsedLink?.kind === 'spotify';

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

        <div className="modal-tabs" role="tablist" aria-label="Add song method">
          <button
            type="button"
            role="tab"
            className={`modal-tab${activeTab === 'upload' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'upload'}
            disabled={isCapturingTab}
            onClick={() => {
              setLocalError(null);
              setActiveTab('upload');
            }}
          >
            <Upload size={15} aria-hidden="true" />
            <span>Upload Audio</span>
          </button>
          <button
            type="button"
            role="tab"
            className={`modal-tab${activeTab === 'record' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'record'}
            disabled={isCapturingTab}
            onClick={() => {
              setLocalError(null);
              setActiveTab('record');
            }}
          >
            <Mic size={15} aria-hidden="true" />
            <span>Hum / Record</span>
          </button>
          <button
            type="button"
            role="tab"
            className={`modal-tab${activeTab === 'link' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'link'}
            onClick={() => {
              setLocalError(null);
              setActiveTab('link');
            }}
          >
            <Link2 size={15} aria-hidden="true" />
            <span>Link / Tab Audio</span>
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'upload' && (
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
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  className="sr-only"
                  aria-label="Choose audio file"
                  accept=".mp3,.wav,.m4a,.flac,.ogg,audio/*"
                  disabled={isBusy}
                  onChange={(e) => handleFilePicked(e.target.files?.[0] ?? null)}
                />
                <Upload size={22} className="dropzone-icon" aria-hidden="true" />
                {selectedFile ? (
                  <div className="dropzone-copy">
                    <strong>{selectedFile.name}</strong>
                    <span>
                      {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB · Click to replace
                    </span>
                  </div>
                ) : (
                  <div className="dropzone-copy">
                    <strong>Drop an audio file or tap to browse</strong>
                    <span>Supports .mp3, .wav, .m4a, .flac, .ogg · 100% local DSP</span>
                  </div>
                )}
              </div>

              <div className="modal-field-row">
                <label className="modal-field">
                  <span className="control-label">Song Title (Optional)</span>
                  <input
                    type="text"
                    className="studio-input"
                    placeholder="e.g. Tum Hi Ho"
                    value={songTitle}
                    disabled={isBusy}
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
                    disabled={isBusy}
                    onChange={(e) => setSongArtist(e.target.value)}
                  />
                </label>
              </div>

              <div className="modal-field">
                <div className="modal-label-row">
                  <span className="control-label">Clip Range (Optional · Seconds)</span>
                  <span className="clip-range-hint">Extract just a 30s chorus or intro</span>
                </div>
                <div className="clip-range-grid">
                  <label className="clip-range-field">
                    <span className="clip-range-sublabel">Start (sec)</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className="studio-input"
                      placeholder="0"
                      aria-label="Clip start seconds"
                      value={startSecInput}
                      disabled={isBusy}
                      onChange={(e) => setStartSecInput(e.target.value)}
                    />
                  </label>
                  <label className="clip-range-field">
                    <span className="clip-range-sublabel">End (sec)</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className="studio-input"
                      placeholder="e.g. 45"
                      aria-label="Clip end seconds"
                      value={endSecInput}
                      disabled={isBusy}
                      onChange={(e) => setEndSecInput(e.target.value)}
                    />
                  </label>
                </div>
              </div>

              <div className="modal-field">
                <span className="control-label">
                  <Sliders size={12} className="inline-label-icon" aria-hidden="true" /> Separation Mode
                </span>
                <div
                  className="segmented-control separation-toggle"
                  role="group"
                  aria-label="Audio separation mode"
                >
                  <button
                    type="button"
                    className={`segmented-btn separation-option${usePolyphonicSeparation ? ' is-active' : ''}`}
                    aria-pressed={usePolyphonicSeparation}
                    disabled={isBusy}
                    onClick={() => setUsePolyphonicSeparation(true)}
                  >
                    Full Mix — Strip Drums &amp; Chords
                  </button>
                  <button
                    type="button"
                    className={`segmented-btn separation-option${!usePolyphonicSeparation ? ' is-active' : ''}`}
                    aria-pressed={!usePolyphonicSeparation}
                    disabled={isBusy}
                    onClick={() => setUsePolyphonicSeparation(false)}
                  >
                    Solo Vocal / Clean Flute
                  </button>
                </div>
              </div>

              {renderDifficultySelector()}

              <div className="modal-actions">
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={isBusy || !selectedFile}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>{isBusy ? 'Transcribing…' : 'Convert to Sargam'}</span>
                </button>
              </div>
            </form>
          )}

          {activeTab === 'record' && (
            <div className="modal-form">
              <div className="record-panel">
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
                      ? 'Recording live… hum or play a clear melody'
                      : 'Hum, sing, or play a melody into your microphone (clean solo mode)'}
                  </span>
                </div>

                <div className="record-actions">
                  {!isRecording ? (
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={isBusy}
                      onClick={() => void handleStartRecording()}
                    >
                      <Mic size={16} aria-hidden="true" />
                      <span>Start Recording</span>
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

              <label className="modal-field">
                <span className="control-label">Title (Optional)</span>
                <input
                  type="text"
                  className="studio-input"
                  placeholder="e.g. Morning Alap Hum"
                  value={songTitle}
                  disabled={isBusy || isRecording}
                  onChange={(e) => setSongTitle(e.target.value)}
                />
              </label>

              {renderDifficultySelector()}
            </div>
          )}

          {activeTab === 'link' && (
            <div className="modal-form">
              <label className="modal-field">
                <div className="modal-label-row">
                  <span className="control-label">YouTube, Spotify, or Direct Audio URL</span>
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
                  placeholder="Paste https://youtu.be/... , Spotify link, or direct .mp3 / .wav URL"
                  value={linkInput}
                  disabled={isLocked}
                  onChange={(e) => setLinkInput(e.target.value)}
                />
              </label>

              {parsedLink?.embedUrl && (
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
              )}

              <label className="modal-field">
                <span className="control-label">Song Title (Optional)</span>
                <input
                  type="text"
                  className="studio-input"
                  placeholder="e.g. Kesariya Flute Cover"
                  value={songTitle}
                  disabled={isLocked}
                  onChange={(e) => setSongTitle(e.target.value)}
                />
              </label>

              {renderDifficultySelector()}

              {isDirectAudioUrl && onTranscribeUrl && (
                <div className="tab-capture-card">
                  <p className="tab-capture-hint">
                    Direct audio file detected — fetch and analyze it locally in your browser.
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={isLocked}
                    onClick={handleTranscribeUrlClick}
                  >
                    <Globe size={16} aria-hidden="true" />
                    <span>{isBusy ? 'Analyzing URL…' : 'Fetch & Analyze URL'}</span>
                  </button>
                </div>
              )}

              <div className="tab-capture-card" data-testid="tab-capture-panel">
                {canCaptureTab ? (
                  <>
                    <p className="tab-capture-hint">
                      Share the browser tab playing YouTube or Spotify with &lsquo;Share tab
                      audio&rsquo; checked — 100% local DSP, zero API keys!
                    </p>

                    {isCapturingTab ? (
                      <div className="tab-capture-live">
                        <div className="record-status-row">
                          <span className="record-dot is-live" aria-hidden="true" />
                          <span className="record-timer" data-testid="tab-capture-timer">
                            {formatDuration(tabCaptureSeconds)}
                          </span>
                          <span className="record-hint">Capturing tab audio…</span>
                        </div>
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={onStopTabCapture}
                        >
                          <Square size={15} fill="currentColor" aria-hidden="true" />
                          <span>Stop &amp; Convert</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={isBusy || !onCaptureTabAudio}
                        onClick={handleStartTabCapture}
                      >
                        <MonitorPlay size={16} aria-hidden="true" />
                        <span>Capture Playing Tab Audio</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="tab-capture-mobile-hint" data-testid="tab-capture-unsupported">
                    <p className="tab-capture-hint">
                      Tab audio capture requires a desktop browser (Chrome or Edge). On mobile, use{' '}
                      <strong>Upload Audio</strong> or <strong>Hum / Record</strong> to transcribe
                      100% locally.
                    </p>
                    <div className="tab-capture-fallback-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={isBusy}
                        onClick={() => setActiveTab('upload')}
                      >
                        <Upload size={14} aria-hidden="true" />
                        <span>Go to Upload Audio</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={isBusy}
                        onClick={() => setActiveTab('record')}
                      >
                        <Mic size={14} aria-hidden="true" />
                        <span>Go to Hum / Record</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {onImportJson && (
                <div className="modal-actions modal-actions-split">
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
                    className="btn-secondary"
                    disabled={isLocked}
                    onClick={() => jsonInputRef.current?.click()}
                  >
                    <FileJson size={15} aria-hidden="true" />
                    <span>Import JSON</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {(isBusy || clampedProgress > 0) && (
            <div className="modal-progress-box" role="status" aria-live="polite">
              <div className="modal-progress-header">
                <span className="modal-progress-stage">
                  {progressStage || 'Processing audio…'}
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
      </div>
    </div>
  );
}
