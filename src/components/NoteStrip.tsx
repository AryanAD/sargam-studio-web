import { useEffect, useRef } from 'react';
import type { NotationMode, ResolvedNote } from '../music/types';
import { SwaraText } from './SwaraText';

export interface NoteStripProps {
  notes: ResolvedNote[];
  activeIndex: number;
  notation: NotationMode;
  isPlaying?: boolean;
  onSelectNote: (index: number) => void;
}

function formatNoteLabel(note: ResolvedNote, notation: NotationMode): string {
  switch (notation) {
    case 'devanagari':
      return note.devanagariLabel;
    case 'english':
      return note.englishLabel;
    case 'western':
      return note.westernNote;
  }
}

function formatBeats(beats: number): string {
  return `${Number.isInteger(beats) ? beats : Number(beats.toFixed(2))}b`;
}

function ornamentSymbol(ornament?: ResolvedNote['event']['ornament'], glideFrom?: string): string | null {
  if (glideFrom || ornament === 'meend') return '↝';
  if (ornament === 'kan') return ' grace';
  if (ornament === 'gamak') return '≈';
  if (ornament === 'hold') return '—';
  return null;
}

export function NoteStrip({
  notes,
  activeIndex,
  notation,
  isPlaying = false,
  onSelectNote,
}: NoteStripProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const isDevanagari = notation === 'devanagari';

  useEffect(() => {
    const el = activeRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
  }, [activeIndex]);

  return (
    <section className="note-strip-wrap" aria-label="Section notes">
      <div className="note-strip" role="list">
        {notes.map((note, idx) => {
          const isActive = idx === activeIndex;
          const isHold = note.event.beats >= 2;
          const label = formatNoteLabel(note, notation);
          const beatLabel = formatBeats(note.event.beats);
          const ornament = ornamentSymbol(note.event.ornament, note.event.glideFrom);
          const hasHalfHole = note.bansuri.holes.some((h) => h === 0.5);

          return (
            <button
              key={note.event.id}
              ref={isActive ? activeRef : null}
              type="button"
              role="listitem"
              className={`note-chip${isHold ? ' is-hold' : ''}${isActive ? ' is-active' : ''}${isActive && isPlaying ? ' is-playing' : ''}`}
              aria-pressed={isActive}
              aria-current={isActive ? 'step' : undefined}
              onClick={() => onSelectNote(idx)}
              title={`${label} (${note.westernNote}) · ${beatLabel}${note.event.glideFrom ? ` · glide from ${note.event.glideFrom}` : ''}`}
            >
              {ornament && (
                <span className="note-chip-ornament" aria-hidden="true">
                  {ornament.trim()}
                </span>
              )}
              <SwaraText
                label={label}
                isDevanagari={isDevanagari}
                className="note-chip-label"
              />
              <span className="note-chip-meta">
                <span>{beatLabel}</span>
                {hasHalfHole && (
                  <span className="note-chip-half" title="Includes half-hole" aria-label="half-hole">
                    ◐
                  </span>
                )}
              </span>
              {note.event.lyric && (
                <span className="note-chip-lyric">{note.event.lyric}</span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
