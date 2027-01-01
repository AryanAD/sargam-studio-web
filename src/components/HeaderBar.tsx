import {
  ArrowRightLeft,
  Gauge,
  Moon,
  Music,
  Pencil,
  Plus,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  BansuriFingeringMode,
  FluteProfile,
  InstrumentKind,
  NotationMode,
  SongCategory,
} from '../music/types';
import { formatFluteProfileLabel } from './SwaraText';

export type LibraryFilterCategory = 'all' | SongCategory;

export interface SongPickerItem {
  id: string;
  title: string;
  artist: string;
  detectedKey: string;
  category: SongCategory;
  isUserSaved?: boolean;
}

export interface HeaderBarProps {
  songs: SongPickerItem[];
  selectedSongId: string;
  onSelectSong: (songId: string) => void;
  selectedCategory?: LibraryFilterCategory;
  onSelectCategory?: (category: LibraryFilterCategory) => void;
  categoryCounts?: Partial<Record<LibraryFilterCategory, number>>;
  instrument: InstrumentKind;
  onSelectInstrument: (instrument: InstrumentKind) => void;
  fluteProfiles: FluteProfile[];
  selectedFluteId: string;
  onSelectFlute: (fluteId: string) => void;
  fingeringMode: BansuriFingeringMode;
  onSelectFingeringMode: (mode: BansuriFingeringMode) => void;
  notation: NotationMode;
  onSelectNotation: (notation: NotationMode) => void;
  autoTranspose: boolean;
  onToggleAutoTranspose: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenPasteSargam?: () => void;
  onOpenTuner?: () => void;
  canEditSong?: boolean;
  onEditSong?: () => void;
  canDeleteSong?: boolean;
  onDeleteSong?: () => void;
  activeKeyLabel?: string;
  isLoadingSamples?: boolean;
}

const INSTRUMENTS: ReadonlyArray<{ id: InstrumentKind; label: string }> = [
  { id: 'bansuri', label: 'Bansuri' },
  { id: 'piano', label: 'Piano' },
  { id: 'recorder', label: 'Recorder' },
  { id: 'guitar', label: 'Guitar' },
];

const NOTATION_MODES: ReadonlyArray<{ id: NotationMode; label: string; isDev?: boolean }> = [
  { id: 'devanagari', label: 'देवनागरी', isDev: true },
  { id: 'english', label: 'Sargam' },
  { id: 'western', label: 'Western' },
];

const CATEGORY_TABS: ReadonlyArray<{ id: LibraryFilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'my_notes', label: 'My Notes' },
  { id: 'alankar', label: 'Alankars' },
  { id: 'raag', label: 'Raags' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'nepali', label: 'Nepali' },
];

export function HeaderBar({
  songs,
  selectedSongId,
  onSelectSong,
  selectedCategory = 'all',
  onSelectCategory,
  categoryCounts,
  instrument,
  onSelectInstrument,
  fluteProfiles,
  selectedFluteId,
  onSelectFlute,
  fingeringMode,
  onSelectFingeringMode,
  notation,
  onSelectNotation,
  autoTranspose,
  onToggleAutoTranspose,
  theme,
  onToggleTheme,
  onOpenPasteSargam,
  onOpenTuner,
  canEditSong = false,
  onEditSong,
  canDeleteSong = false,
  onDeleteSong,
  activeKeyLabel,
  isLoadingSamples = false,
}: HeaderBarProps) {
  return (
    <header className="studio-header no-print">
      <div className="header-top-row">
        <div className="brand-mark">
          <span className="brand-icon" aria-hidden="true">
            <Music size={18} strokeWidth={2.2} />
          </span>
          <div className="brand-copy">
            <div className="brand-title-row">
              <h1 className="brand-title">Sargam Studio</h1>
              {activeKeyLabel && (
                <span
                  className="active-key-badge"
                  data-testid="active-key-badge"
                  title="Active playback tonic key for all instruments"
                >
                  Key: {activeKeyLabel}
                </span>
              )}
              {isLoadingSamples && (
                <span
                  className="sample-loading-pill"
                  role="status"
                  aria-live="polite"
                  data-testid="header-loading-samples"
                >
                  <span className="sample-loading-dot" aria-hidden="true" />
                  <span>Loading sounds…</span>
                </span>
              )}
            </div>
            <span className="brand-subtitle">
              Raag, Alankar, Hindi &amp; Nepali Bansuri Studio
            </span>
          </div>
        </div>

        <div className="header-quick-actions">
          {onOpenPasteSargam && (
            <button
              type="button"
              className="action-pill-primary"
              onClick={onOpenPasteSargam}
              title="Paste your own written Sargam notes and save them to your library"
            >
              <Plus size={15} strokeWidth={2.4} aria-hidden="true" />
              <span>Paste Sargam</span>
            </button>
          )}

          {onOpenTuner && (
            <button
              type="button"
              className="toggle-pill"
              onClick={onOpenTuner}
              title="Detect your physical flute scale or open the live pitch tuner"
            >
              <Gauge size={14} aria-hidden="true" />
              <span>Tuner</span>
            </button>
          )}

          <button
            type="button"
            className={`toggle-pill${autoTranspose ? ' is-active' : ''}`}
            aria-pressed={autoTranspose}
            onClick={onToggleAutoTranspose}
            title="Transpose playback pitch to match your physical flute scale"
          >
            <ArrowRightLeft size={14} aria-hidden="true" />
            <span>Auto-Transpose</span>
          </button>

          <button
            type="button"
            className="icon-button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? (
              <Sun size={17} aria-hidden="true" />
            ) : (
              <Moon size={17} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {onSelectCategory && (
        <div
          className="category-filter-bar"
          role="tablist"
          aria-label="Practice library category"
          data-testid="category-filter-bar"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = selectedCategory === tab.id;
            const count = categoryCounts?.[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`category-pill${active ? ' is-active' : ''}`}
                onClick={() => onSelectCategory(tab.id)}
              >
                <span>{tab.label}</span>
                {typeof count === 'number' && (
                  <span className="category-pill-count">{count}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="header-controls-grid">
        <div className="control-field control-field-song">
          <label htmlFor="studio-song-select" className="control-label">
            Practice Library
          </label>
          <div className="song-select-row">
            <select
              id="studio-song-select"
              className="studio-select"
              aria-label="Select song"
              value={songs.length > 0 ? selectedSongId : ''}
              disabled={songs.length === 0}
              onChange={(e) => onSelectSong(e.target.value)}
            >
              {songs.length === 0 ? (
                <option value="">No saved notes yet — click + Paste Sargam</option>
              ) : (
                songs.map((song) => (
                  <option key={song.id} value={song.id}>
                    {song.title} — {song.artist} ({song.detectedKey})
                  </option>
                ))
              )}
            </select>
            {canEditSong && onEditSong && (
              <button
                type="button"
                className="icon-button"
                onClick={onEditSong}
                aria-label="Edit saved notes"
                title="Edit your saved Sargam notes"
              >
                <Pencil size={15} aria-hidden="true" />
              </button>
            )}
            {canDeleteSong && onDeleteSong && (
              <button
                type="button"
                className="icon-button icon-button-danger"
                onClick={onDeleteSong}
                aria-label="Delete saved song"
                title="Delete this saved song"
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <label className="control-field control-field-flute">
          <span className="control-label">Physical Flute Scale</span>
          <select
            className="studio-select"
            aria-label="Physical flute scale"
            value={selectedFluteId}
            onChange={(e) => onSelectFlute(e.target.value)}
          >
            {fluteProfiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {formatFluteProfileLabel(profile)}
              </option>
            ))}
          </select>
        </label>

        <div className="control-field control-field-instrument">
          <span className="control-label">Instrument</span>
          <div className="segmented-control" role="group" aria-label="Instrument switcher">
            {INSTRUMENTS.map((item) => {
              const active = instrument === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`segmented-btn${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onSelectInstrument(item.id)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="control-field control-field-notation">
          <span className="control-label">Notation</span>
          <div className="segmented-control" role="group" aria-label="Notation mode">
            {NOTATION_MODES.map((item) => {
              const active = notation === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`segmented-btn${active ? ' is-active' : ''}${item.isDev ? ' devanagari' : ''}`}
                  aria-pressed={active}
                  onClick={() => onSelectNotation(item.id)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="control-field control-field-mode">
          <span className="control-label">Bansuri Mode</span>
          <div className="segmented-control" role="group" aria-label="Bansuri fingering mode">
            <button
              type="button"
              className={`segmented-btn${fingeringMode === 'hindustani_3_closed' ? ' is-active' : ''}`}
              aria-pressed={fingeringMode === 'hindustani_3_closed'}
              onClick={() => onSelectFingeringMode('hindustani_3_closed')}
            >
              3-Closed Hindustani
            </button>
            <button
              type="button"
              className={`segmented-btn${fingeringMode === 'beginner_6_closed' ? ' is-active' : ''}`}
              aria-pressed={fingeringMode === 'beginner_6_closed'}
              onClick={() => onSelectFingeringMode('beginner_6_closed')}
            >
              6-Closed Beginner
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
