import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  FileJson,
  NotebookPen,
  X,
} from 'lucide-react';
import {
  buildSongDocumentFromSargam,
  formatSwaraLabel,
  parseSargamText,
  songSectionsToRawText,
  type BansuriFingeringMode,
  type NotationMode,
  type SongCategory,
  type SongDocumentV2,
  type TaalId,
} from '../music';
import { SwaraText } from './SwaraText';

export interface PasteSargamModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveSong: (song: SongDocumentV2) => Promise<void> | void;
  onImportJson?: (jsonText: string) => Promise<void> | void;
  editingSong?: SongDocumentV2 | null;
  defaultTonicMidi?: number;
  defaultFingeringMode?: BansuriFingeringMode;
  notation?: NotationMode;
  isBusy?: boolean;
  error?: string | null;
}

const KEY_OPTIONS: ReadonlyArray<{ midi: number; label: string }> = [
  { midi: 60, label: 'C4 (C Major)' },
  { midi: 61, label: 'C#4 (C# Major)' },
  { midi: 62, label: 'D4 (D Major)' },
  { midi: 63, label: 'D#4 (D# Major)' },
  { midi: 64, label: 'E4 (E Major)' },
  { midi: 65, label: 'F4 (F Major)' },
  { midi: 66, label: 'F#4 (F# Major)' },
  { midi: 67, label: 'G4 (G Major)' },
  { midi: 68, label: 'G#4 (G# Major)' },
  { midi: 69, label: 'A4 (A Major)' },
  { midi: 70, label: 'A#4 (A# Major)' },
  { midi: 71, label: 'B4 (B Major)' },
  { midi: 72, label: 'C5 (C Natural)' },
];

const CATEGORY_OPTIONS: ReadonlyArray<{ id: SongCategory; label: string }> = [
  { id: 'my_notes', label: 'My Notes' },
  { id: 'nepali', label: 'Nepali' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'raag', label: 'Raag' },
  { id: 'alankar', label: 'Alankar' },
];

const TAAL_OPTIONS: ReadonlyArray<{ id: TaalId; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'keherwa', label: 'Keherwa (8)' },
  { id: 'dadra', label: 'Dadra (6)' },
  { id: 'teentaal', label: 'Teentaal (16)' },
  { id: 'rupak', label: 'Rupak (7)' },
  { id: 'metronome', label: 'Metronome (4)' },
];

const QUICK_INSERT_TOKENS: ReadonlyArray<string> = [
  '.P',
  '.D',
  '.N',
  'S',
  'r',
  'R',
  'g',
  'G',
  'm',
  'M',
  'P',
  'd',
  'D',
  'n',
  'N',
  "S'",
  "R'",
  "G'",
  "P'",
  '-',
];

function findClosestKeyOption(midi: number): { midi: number; label: string } {
  const exact = KEY_OPTIONS.find((k) => k.midi === midi);
  if (exact) return exact;
  return KEY_OPTIONS.find((k) => k.midi === 67) ?? KEY_OPTIONS[0];
}

export function PasteSargamModal({
  isOpen,
  onClose,
  onSaveSong,
  onImportJson,
  editingSong = null,
  defaultTonicMidi = 67,
  defaultFingeringMode = 'hindustani_3_closed',
  notation = 'devanagari',
  isBusy = false,
  error = null,
}: PasteSargamModalProps) {
  const titleId = useId();
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [category, setCategory] = useState<SongCategory>('my_notes');
  const [tonicMidi, setTonicMidi] = useState<number>(findClosestKeyOption(defaultTonicMidi).midi);
  const [bpm, setBpm] = useState<number>(84);
  const [taal, setTaal] = useState<TaalId>('keherwa');
  const [rawNotes, setRawNotes] = useState('');
  const [lowercaseKomal, setLowercaseKomal] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setLocalError(null);
      return;
    }

    if (editingSong) {
      setTitle(editingSong.title);
      setArtist(editingSong.artist === 'My Notes' ? '' : editingSong.artist);
      setCategory(editingSong.category ?? 'my_notes');
      setTonicMidi(findClosestKeyOption(editingSong.tonicMidi).midi);
      setBpm(editingSong.bpm);
      setTaal(editingSong.taal);
      setRawNotes(songSectionsToRawText(editingSong));
      setLowercaseKomal(true);
      setLocalError(null);
    } else {
      setTitle('');
      setArtist('');
      setCategory('my_notes');
      setTonicMidi(findClosestKeyOption(defaultTonicMidi).midi);
      setBpm(84);
      setTaal('keherwa');
      setRawNotes('');
      setLowercaseKomal(true);
      setLocalError(null);
    }
  }, [isOpen, editingSong, defaultTonicMidi]);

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

  const parsedPreview = useMemo(
    () =>
      parseSargamText(rawNotes, {
        lowercaseSingleLetterKomal: lowercaseKomal,
      }),
    [rawNotes, lowercaseKomal],
  );

  if (!isOpen) return null;

  const combinedError = localError || error;
  const canSubmit = !isBusy && title.trim().length > 0 && parsedPreview.totalNotes > 0;

  const handleInsertToken = (token: string) => {
    setRawNotes((prev) => {
      const needsSpace = prev.length > 0 && !/[\s\n]$/.test(prev);
      return `${prev}${needsSpace ? ' ' : ''}${token} `;
    });
    textareaRef.current?.focus();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLocalError(null);

    try {
      const keyOpt = findClosestKeyOption(tonicMidi);
      const doc = buildSongDocumentFromSargam({
        id: editingSong?.id,
        title,
        artist: artist.trim() || undefined,
        category,
        rawNotes,
        tonicMidi: keyOpt.midi,
        detectedKey: keyOpt.label,
        bpm,
        taal,
        fingeringMode: editingSong?.defaultFingeringMode ?? defaultFingeringMode,
        lowercaseSingleLetterKomal: lowercaseKomal,
      });
      await onSaveSong(doc);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Could not save your Sargam notes.',
      );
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

  const previewNotation: NotationMode = notation === 'western' ? 'english' : notation;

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
        className="modal-dialog modal-dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <NotebookPen size={18} className="modal-title-icon" aria-hidden="true" />
            <h2 id={titleId} className="modal-title">
              {editingSong ? 'Edit Saved Sargam Notes' : 'Paste Your Sargam Notes'}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close Paste Sargam dialog"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <form className="modal-body modal-form" onSubmit={handleSubmit}>
          <div className="modal-field-row">
            <label className="modal-field">
              <span className="control-label">Song / Practice Title *</span>
              <input
                type="text"
                className="studio-input"
                placeholder="e.g. The Mountain, Resham Firiri, My Raag Drill"
                value={title}
                disabled={isBusy}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <label className="modal-field">
              <span className="control-label">Artist or Note (Optional)</span>
              <input
                type="text"
                className="studio-input"
                placeholder="e.g. Gorillaz, Phone Notes, Morning Practice"
                value={artist}
                disabled={isBusy}
                onChange={(e) => setArtist(e.target.value)}
              />
            </label>
          </div>

          <div className="modal-field-row modal-field-row-four">
            <label className="modal-field">
              <span className="control-label">Category</span>
              <select
                className="studio-select"
                aria-label="Category"
                value={category}
                disabled={isBusy}
                onChange={(e) => setCategory(e.target.value as SongCategory)}
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="modal-field">
              <span className="control-label">Scale / Key (Sa)</span>
              <select
                className="studio-select"
                aria-label="Scale or key"
                value={tonicMidi}
                disabled={isBusy}
                onChange={(e) => setTonicMidi(Number(e.target.value))}
              >
                {KEY_OPTIONS.map((opt) => (
                  <option key={opt.midi} value={opt.midi}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="modal-field">
              <span className="control-label">Tempo (BPM)</span>
              <input
                type="number"
                className="studio-input"
                aria-label="Tempo BPM"
                min={30}
                max={240}
                value={bpm}
                disabled={isBusy}
                onChange={(e) => setBpm(Number(e.target.value) || 84)}
              />
            </label>

            <label className="modal-field">
              <span className="control-label">Default Taal</span>
              <select
                className="studio-select"
                aria-label="Default taal"
                value={taal}
                disabled={isBusy}
                onChange={(e) => setTaal(e.target.value as TaalId)}
              >
                {TAAL_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="modal-field">
            <div className="modal-label-row">
              <span className="control-label">Quick-Insert Swara</span>
              <span className="paste-format-hint">
                Tap to append · <code>&apos;</code> high · <code>.</code> low · <code>-</code> hold
              </span>
            </div>
            <div className="quick-swara-bar" role="group" aria-label="Quick insert swara buttons">
              {QUICK_INSERT_TOKENS.map((tok) => (
                <button
                  key={tok}
                  type="button"
                  className="quick-swara-chip"
                  disabled={isBusy}
                  onClick={() => handleInsertToken(tok)}
                >
                  {tok}
                </button>
              ))}
            </div>
          </div>

          <label className="modal-field">
            <div className="modal-label-row">
              <span className="control-label">Sargam Notes *</span>
              <span className="paste-format-hint">
                Accepts <code>Sa Re Ga</code>, <code>S R G m M P D N</code>, or <code>सा रे ग</code>
              </span>
            </div>
            <textarea
              ref={textareaRef}
              className="studio-textarea"
              rows={6}
              placeholder={
                "[Main Hook]\nGa Pa Sa' - - Ga Pa Ni - -\nNi Dha Pa Ma Ga Re Sa\n\n[Part 2]\nS R G m P D N S'"
              }
              value={rawNotes}
              disabled={isBusy}
              onChange={(e) => setRawNotes(e.target.value)}
            />
          </label>

          <label className="paste-checkbox-row">
            <input
              type="checkbox"
              checked={lowercaseKomal}
              disabled={isBusy}
              onChange={(e) => setLowercaseKomal(e.target.checked)}
            />
            <span>
              Treat lowercase single letters (<code>r g d n</code>) as Komal (full words like{' '}
              <code>ga pa sa</code> stay Shuddha unless marked <code>ga(k)</code> / <code>ga_</code>)
            </span>
          </label>

          <div className="paste-preview-card" data-testid="sargam-live-preview">
            <div className="paste-preview-header">
              <strong>Live Preview</strong>
              <span className="paste-preview-stats">
                {parsedPreview.sections.length}{' '}
                {parsedPreview.sections.length === 1 ? 'section' : 'sections'} ·{' '}
                {parsedPreview.totalNotes}{' '}
                {parsedPreview.totalNotes === 1 ? 'note' : 'notes'}
              </span>
            </div>

            {parsedPreview.totalNotes === 0 ? (
              <p className="paste-preview-empty">
                Paste or type your Sargam notes above to see them rendered live.
              </p>
            ) : (
              <div className="paste-preview-sections">
                {parsedPreview.sections.map((sec) => (
                  <div key={sec.label} className="paste-preview-section">
                    <span className="paste-preview-sec-label">{sec.label}</span>
                    <div className="paste-preview-chips">
                      {sec.notes.slice(0, 36).map((note, idx) => (
                        <span key={`${sec.label}-${idx}`} className="paste-preview-chip">
                          <SwaraText
                            label={formatSwaraLabel(note.swaraKey, previewNotation)}
                            isDevanagari={previewNotation === 'devanagari'}
                          />
                          {note.beats > 1 && (
                            <span className="paste-preview-beats">{note.beats}b</span>
                          )}
                        </span>
                      ))}
                      {sec.notes.length > 36 && (
                        <span className="paste-preview-more">
                          +{sec.notes.length - 36} more
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {parsedPreview.unrecognizedTokens.length > 0 && (
              <p className="paste-preview-warn" data-testid="paste-unrecognized-tokens">
                Skipped unrecognized: {parsedPreview.unrecognizedTokens.slice(0, 8).join(', ')}
              </p>
            )}
          </div>

          {combinedError && (
            <div className="modal-error-box" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{combinedError}</span>
            </div>
          )}

          <div className="modal-footer-bar">
            {onImportJson ? (
              <>
                <input
                  ref={jsonInputRef}
                  type="file"
                  className="sr-only"
                  aria-label="Import song JSON file"
                  accept=".json,application/json"
                  disabled={isBusy}
                  onChange={handleJsonImportChange}
                />
                <button
                  type="button"
                  className="btn-secondary btn-compact"
                  disabled={isBusy}
                  onClick={() => jsonInputRef.current?.click()}
                >
                  <FileJson size={14} aria-hidden="true" />
                  <span>Import JSON</span>
                </button>
              </>
            ) : (
              <span />
            )}

            <button type="submit" className="btn-primary" disabled={!canSubmit}>
              <Check size={16} aria-hidden="true" />
              <span>{editingSong ? 'Update Saved Notes' : 'Save to My Notes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
