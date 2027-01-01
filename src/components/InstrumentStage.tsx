import type {
  BansuriFingeringMode,
  FluteProfile,
  GuitarPosition,
  InstrumentKind,
  NotationMode,
  RecorderFingering,
  ResolvedNote,
} from '../music/types';
import { BansuriDiagram } from './BansuriDiagram';
import { GuitarDiagram } from './GuitarDiagram';
import { PianoDiagram } from './PianoDiagram';
import { RecorderDiagram } from './RecorderDiagram';
import { SwaraText } from './SwaraText';

export interface InstrumentStageProps {
  instrument: InstrumentKind;
  onInstrumentChange: (instrument: InstrumentKind) => void;
  activeNote: ResolvedNote | null;
  notation: NotationMode;
  tonicMidi: number;
  fluteProfile: FluteProfile;
  fingeringMode: BansuriFingeringMode;
  recorderFingering: RecorderFingering;
  guitarPosition: GuitarPosition;
  onPianoKeyClick?: (midi: number) => void;
  isLoadingSamples?: boolean;
}

const INSTRUMENTS: ReadonlyArray<{ id: InstrumentKind; label: string }> = [
  { id: 'bansuri', label: 'Bansuri' },
  { id: 'piano', label: 'Piano' },
  { id: 'recorder', label: 'Recorder' },
  { id: 'guitar', label: 'Guitar' },
];

function formatActiveLabel(note: ResolvedNote, notation: NotationMode): string {
  switch (notation) {
    case 'devanagari':
      return note.devanagariLabel;
    case 'english':
      return note.englishLabel;
    case 'western':
      return note.westernNote;
  }
}

export function InstrumentStage({
  instrument,
  onInstrumentChange,
  activeNote,
  notation,
  tonicMidi,
  fluteProfile,
  fingeringMode,
  recorderFingering,
  guitarPosition,
  onPianoKeyClick,
  isLoadingSamples = false,
}: InstrumentStageProps) {
  const isDevanagari = notation === 'devanagari';

  return (
    <section className="instrument-stage" aria-label="Instrument visualizer">
      <div className="stage-header">
        <div className="stage-tabs" role="tablist" aria-label="Instrument view">
          {INSTRUMENTS.map((item) => {
            const isSelected = instrument === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`stage-tab${isSelected ? ' is-active' : ''}`}
                onClick={() => onInstrumentChange(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="stage-header-status">
          {isLoadingSamples && (
            <span
              className="sample-loading-pill"
              role="status"
              aria-live="polite"
              data-testid="stage-loading-samples"
            >
              <span className="sample-loading-dot" aria-hidden="true" />
              <span>Loading studio samples…</span>
            </span>
          )}

          {activeNote && (
            <div className="stage-active-pill" aria-live="polite">
              <SwaraText label={formatActiveLabel(activeNote, notation)} isDevanagari={isDevanagari} />
              <span className="stage-active-sep" aria-hidden="true">
                ·
              </span>
              <span>{activeNote.westernNote}</span>
            </div>
          )}
        </div>
      </div>

      <div className="stage-body">
        {!activeNote ? (
          <div className="stage-empty">
            <p>Select a note below to inspect its fingering and pitch.</p>
          </div>
        ) : (
          <>
            {instrument === 'bansuri' && (
              <BansuriDiagram
                swaraLabel={formatActiveLabel(activeNote, notation)}
                westernNote={activeNote.westernNote}
                playbackFreq={activeNote.playbackFreq}
                fingering={activeNote.bansuri}
                fluteProfile={fluteProfile}
                fingeringMode={fingeringMode}
                isDevanagari={isDevanagari}
              />
            )}

            {instrument === 'piano' && (
              <PianoDiagram
                playbackMidi={activeNote.playbackMidi}
                playbackFreq={activeNote.playbackFreq}
                tonicMidi={tonicMidi}
                swaraLabel={formatActiveLabel(activeNote, notation)}
                westernNote={activeNote.westernNote}
                isDevanagari={isDevanagari}
                onKeyClick={onPianoKeyClick}
              />
            )}

            {instrument === 'recorder' && (
              <RecorderDiagram
                swaraLabel={formatActiveLabel(activeNote, notation)}
                westernNote={activeNote.westernNote}
                playbackFreq={activeNote.playbackFreq}
                fingering={recorderFingering}
                isDevanagari={isDevanagari}
              />
            )}

            {instrument === 'guitar' && (
              <GuitarDiagram
                swaraLabel={formatActiveLabel(activeNote, notation)}
                westernNote={activeNote.westernNote}
                playbackFreq={activeNote.playbackFreq}
                position={guitarPosition}
                isDevanagari={isDevanagari}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
