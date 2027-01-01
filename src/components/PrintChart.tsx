import type {
  BansuriFingeringMode,
  FluteProfile,
  NotationMode,
  ResolvedNote,
  SongDocumentV2,
  SongSection,
} from '../music/types';
import { SwaraText, formatFluteProfileLabel } from './SwaraText';

export interface PrintChartProps {
  song: SongDocumentV2;
  bpm: number;
  fluteProfile: FluteProfile;
  fingeringMode: BansuriFingeringMode;
  notation: NotationMode;
  resolvedSections: Array<{
    section: SongSection;
    notes: ResolvedNote[];
  }>;
}

function formatPrintLabel(note: ResolvedNote, notation: NotationMode): string {
  switch (notation) {
    case 'devanagari':
      return note.devanagariLabel;
    case 'english':
      return note.englishLabel;
    case 'western':
      return note.westernNote;
  }
}

export function PrintChart({
  song,
  bpm,
  fluteProfile,
  fingeringMode,
  notation,
  resolvedSections,
}: PrintChartProps) {
  const modeText =
    fingeringMode === 'beginner_6_closed'
      ? '6-Closed Beginner (All 6 holes = Sa)'
      : '3-Closed Hindustani (Top 3 holes = Sa)';
  const isDevanagari = notation === 'devanagari';

  return (
    <article className="print-chart" aria-label="Printable Sargam Chart">
      <header className="print-chart-header">
        <div>
          <h1 className="print-chart-title">{song.title}</h1>
          <p className="print-chart-artist">{song.artist}</p>
        </div>
        <dl className="print-chart-meta">
          <div>
            <dt>Key</dt>
            <dd>{song.detectedKey}</dd>
          </div>
          <div>
            <dt>Tempo</dt>
            <dd>{bpm} BPM</dd>
          </div>
          <div>
            <dt>Flute</dt>
            <dd>{formatFluteProfileLabel(fluteProfile)}</dd>
          </div>
          <div>
            <dt>Mode</dt>
            <dd>{modeText}</dd>
          </div>
        </dl>
      </header>

      <div className="print-chart-sections">
        {resolvedSections.map(({ section, notes }) => (
          <section key={section.id} className="print-section print-keep">
            <h2 className="print-section-title">{section.label}</h2>
            <p className="print-section-desc">{section.description}</p>
            {section.tip && <p className="print-section-tip">Tip: {section.tip}</p>}

            <div className="print-notes-grid">
              {notes.map((note) => (
                <div key={note.event.id} className="print-note-cell">
                  <SwaraText
                    label={formatPrintLabel(note, notation)}
                    isDevanagari={isDevanagari}
                    className="print-note-swara"
                  />
                  <span className="print-note-beats">{note.event.beats}b</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </article>
  );
}
