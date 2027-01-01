import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  FileJson,
  Link2,
  Mic,
  Music2,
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
}

export interface AddSongModalProps {
  isOpen: boolean;
  onClose: () => void;
  onTranscribeFile: (file: File, meta: TranscribeMeta) => Promise<void> | void;
  onGenerateFromLink: (
    input: string,
    apiKey: string,
    difficulty: DifficultyLevel,
  ) => Promise<void> | void;
  onImportJson?: (jsonText: string) => Promise<void> | void;
  savedApiKey?: string;
  onSaveApiKey?: (apiKey: string) => void;
  isBusy?: boolean;
  progress?: number;
  progressStage?: string;
  error?: string | null;
  initialTab?: AddSongTab;
}

const GEMINI_KEY_STORAGE = 'sargam_studio_gemini_api_key';

const DIFFICULTIES: ReadonlyArray<{ id: DifficultyLevel; label: string }> = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'pro', label: 'Pro' },
];

function detectLinkPlatform(raw: string): ParsedSongLink['kind'] | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(trimmed)) {
    return 'youtube';
  }
  if (/open\.spotify\.com|spotify:/i.test(trimmed)) {
    return 'spotify';
  }
  if (/^https?:\/\/.+\.(?:mp3|wav|m4a|flac|ogg)(?:\?.*)?$/i.test(trimmed)) {
    return 'audio_url';
  }
  return 'query';
}

function getPlatformChipLabel(kind: ParsedSongLink['kind']): string {
  switch (kind) {
    case 'youtube':
      return 'YouTube';
    case 'spotify':
      return 'Spotify';
    case 'audio_url':
      return 'Audio URL';
    case 'query':
      return 'Song Query';
  }
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function readStoredApiKey(): string {
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function AddSongModal({
  isOpen,
  onClose,
  onTranscribeFile,
  onGenerateFromLink,
  onImportJson,
  savedApiKey,
  onSaveApiKey,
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
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');

  // Link / AI state
  const [linkInput, setLinkInput] = useState('');
  const [apiKey, setApiKey] = useState<string>(() => savedApiKey ?? readStoredApiKey());
  const [showApiKey, setShowApiKey] = useState(false);

  // Record / Hum state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (savedApiKey !== undefined) {
      setApiKey(savedApiKey);
    }
  }, [savedApiKey]);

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
      setSelectedFile(null);
      setSongTitle('');
      setSongArtist('');
      setLinkInput('');
      setRecordSeconds(0);
      setLocalError(null);
    }
    return () => {
      cleanupRecordingResources();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  const detectedPlatform = useMemo(() => detectLinkPlatform(linkInput), [linkInput]);

  if (!isOpen) return null;

  const clampedProgress = Math.max(0, Math.min(100, Math.round(progress)));
  const combinedError = localError || error;

  const handleApiKeyChange = (value: string) => {
    setApiKey(value);
    const trimmed = value.trim();
    if (onSaveApiKey) {
      onSaveApiKey(trimmed);
      return;
    }
    try {
      if (trimmed) {
        window.localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
      } else {
        window.localStorage.removeItem(GEMINI_KEY_STORAGE);
      }
    } catch {
      // Ignore private browsing storage errors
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
      setLocalError('Please select an audio file (.mp3, .wav, .m4a, .flac, or .ogg).');
      return;
    }
    setLocalError(null);
    void onTranscribeFile(selectedFile, {
      title: songTitle.trim() || undefined,
      artist: songArtist.trim() || undefined,
      difficulty,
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
          setLocalError('No audio was captured. Please try humming or playing closer to the mic.');
          return;
        }
        const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
        const recordedFile = new File([blob], `mic-recording.${ext}`, { type: mimeType });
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

  const handleLinkSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!linkInput.trim()) {
      setLocalError('Paste a YouTube link, Spotify link, or type a song name.');
      return;
    }
    setLocalError(null);
    void onGenerateFromLink(linkInput.trim(), apiKey.trim(), difficulty);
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
              disabled={isBusy}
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
        if (e.target === e.currentTarget && !isBusy) {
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
            disabled={isBusy}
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
            onClick={() => {
              setLocalError(null);
              setActiveTab('record');
            }}
          >
            <Mic size={15} aria-hidden="true" />
            <span>Record / Hum</span>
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
            <span>Link / AI</span>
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
                    <span>Supports .mp3, .wav, .m4a, .flac, .ogg · Transcribed 100% locally</span>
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
                      : 'Hum, sing, or play a melody into your microphone'}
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
            <form className="modal-form" onSubmit={handleLinkSubmit}>
              <label className="modal-field">
                <div className="modal-label-row">
                  <span className="control-label">YouTube / Spotify Link or Song Name</span>
                  {detectedPlatform && (
                    <span
                      className={`platform-chip platform-${detectedPlatform}`}
                      data-testid="detected-platform-chip"
                    >
                      {getPlatformChipLabel(detectedPlatform)}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  className="studio-input"
                  placeholder='Paste https://youtu.be/... , Spotify link, or type "Kesariya"'
                  value={linkInput}
                  disabled={isBusy}
                  onChange={(e) => setLinkInput(e.target.value)}
                />
              </label>

              <div className="modal-field">
                <label htmlFor="gemini-api-key-input" className="control-label">
                  Gemini API Key (Optional · BYOK)
                </label>
                <div className="input-with-action">
                  <input
                    id="gemini-api-key-input"
                    type={showApiKey ? 'text' : 'password'}
                    className="studio-input"
                    placeholder="AIza..."
                    autoComplete="off"
                    value={apiKey}
                    disabled={isBusy}
                    onChange={(e) => handleApiKeyChange(e.target.value)}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setShowApiKey((prev) => !prev)}
                    aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showApiKey ? (
                      <EyeOff size={15} aria-hidden="true" />
                    ) : (
                      <Eye size={15} aria-hidden="true" />
                    )}
                  </button>
                </div>
                <p className="field-privacy-note">
                  Stored only on your device in browser localStorage and connects directly to
                  Google&apos;s Gemini API — zero backend server.
                </p>
              </div>

              {renderDifficultySelector()}

              <div className="modal-actions modal-actions-split">
                {onImportJson && (
                  <>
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
                      disabled={isBusy}
                      onClick={() => jsonInputRef.current?.click()}
                    >
                      <FileJson size={15} aria-hidden="true" />
                      <span>Import JSON</span>
                    </button>
                  </>
                )}

                <button
                  type="submit"
                  className="btn-primary"
                  disabled={isBusy || !linkInput.trim()}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>{isBusy ? 'Generating…' : 'Generate Sargam Sheet'}</span>
                </button>
              </div>
            </form>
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
