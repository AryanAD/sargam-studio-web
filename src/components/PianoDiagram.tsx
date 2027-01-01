import { SwaraText } from './SwaraText';

export interface PianoDiagramProps {
  playbackMidi: number;
  playbackFreq: number;
  tonicMidi: number;
  swaraLabel: string;
  westernNote: string;
  isDevanagari?: boolean;
  onKeyClick?: (midi: number) => void;
}

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

function midiToLabel(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${octave}`;
}

/**
 * Compute a 2.5-octave (30 semitone, starting on C) keyboard window that
 * always contains playbackMidi and tries to include tonicMidi as well.
 */
function computeKeyboardRange(playbackMidi: number, tonicMidi: number): { startMidi: number; endMidi: number } {
  const anchor = Math.min(playbackMidi, tonicMidi);
  let startMidi = Math.floor(anchor / 12) * 12;
  // Ensure playbackMidi fits within 30 semitones [startMidi, startMidi + 29]
  while (playbackMidi > startMidi + 29) {
    startMidi += 12;
  }
  while (playbackMidi < startMidi) {
    startMidi -= 12;
  }
  startMidi = Math.max(24, Math.min(96, startMidi));
  return { startMidi, endMidi: startMidi + 29 };
}

interface PianoKeyDef {
  midi: number;
  isBlack: boolean;
  x: number;
  width: number;
  height: number;
  label: string;
}

function buildKeys(startMidi: number, endMidi: number): {
  whiteKeys: PianoKeyDef[];
  blackKeys: PianoKeyDef[];
  totalWidth: number;
} {
  const WHITE_W = 28;
  const WHITE_H = 116;
  const BLACK_W = 18;
  const BLACK_H = 72;

  const whiteKeys: PianoKeyDef[] = [];
  const blackKeys: PianoKeyDef[] = [];
  let whiteIdx = 0;

  for (let midi = startMidi; midi <= endMidi; midi += 1) {
    const pc = ((midi % 12) + 12) % 12;
    const label = midiToLabel(midi);
    if (BLACK_PITCH_CLASSES.has(pc)) {
      const x = whiteIdx * WHITE_W - BLACK_W / 2;
      blackKeys.push({
        midi,
        isBlack: true,
        x,
        width: BLACK_W,
        height: BLACK_H,
        label,
      });
    } else {
      const x = whiteIdx * WHITE_W;
      whiteKeys.push({
        midi,
        isBlack: false,
        x,
        width: WHITE_W,
        height: WHITE_H,
        label,
      });
      whiteIdx += 1;
    }
  }

  return { whiteKeys, blackKeys, totalWidth: whiteIdx * WHITE_W };
}

export function PianoDiagram({
  playbackMidi,
  playbackFreq,
  tonicMidi,
  swaraLabel,
  westernNote,
  isDevanagari = false,
  onKeyClick,
}: PianoDiagramProps) {
  const { startMidi, endMidi } = computeKeyboardRange(playbackMidi, tonicMidi);
  const { whiteKeys, blackKeys, totalWidth } = buildKeys(startMidi, endMidi);
  const freqLabel = Number.isFinite(playbackFreq) ? `${playbackFreq.toFixed(1)} Hz` : '';

  return (
    <div className="visualizer-card piano-visualizer" data-testid="piano-diagram">
      <div className="note-readout">
        <SwaraText
          label={swaraLabel}
          isDevanagari={isDevanagari}
          className="note-readout-primary"
        />
        <div className="note-readout-details">
          <span className="note-readout-pitch">
            {westernNote}
            {freqLabel ? ` · ${freqLabel}` : ''}
          </span>
          <span className="note-readout-summary">
            Tonic (Sa): {midiToLabel(tonicMidi)} · Range {midiToLabel(startMidi)}–{midiToLabel(endMidi)}
          </span>
        </div>
      </div>

      <div className="svg-frame">
        <svg
          className="piano-svg"
          viewBox={`0 0 ${totalWidth + 4} 124`}
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`Piano keyboard highlighting ${westernNote} (${swaraLabel}), tonic Sa at ${midiToLabel(tonicMidi)}`}
        >
          <g transform="translate(2, 4)">
            {/* White keys */}
            {whiteKeys.map((key) => {
              const isActive = key.midi === playbackMidi;
              const isTonic = key.midi === tonicMidi;
              const isC = key.midi % 12 === 0;
              return (
                <g
                  key={key.midi}
                  data-midi={key.midi}
                  data-active={isActive ? 'true' : 'false'}
                  data-tonic={isTonic ? 'true' : 'false'}
                  className={onKeyClick ? 'piano-key-clickable' : undefined}
                  onClick={onKeyClick ? () => onKeyClick(key.midi) : undefined}
                >
                  <rect
                    x={key.x}
                    y={0}
                    width={key.width}
                    height={key.height}
                    rx="3"
                    fill={
                      isActive
                        ? 'var(--accent)'
                        : isTonic
                          ? 'var(--accent-soft)'
                          : 'var(--bg-elevated)'
                    }
                    stroke="var(--border-strong)"
                    strokeWidth="1.2"
                  />
                  {isTonic && (
                    <text
                      x={key.x + key.width / 2}
                      y={key.height - 22}
                      fontSize="9.5"
                      fontWeight="700"
                      textAnchor="middle"
                      fill={isActive ? 'var(--on-accent)' : 'var(--accent)'}
                    >
                      Sa
                    </text>
                  )}
                  {(isC || isActive) && (
                    <text
                      x={key.x + key.width / 2}
                      y={key.height - 7}
                      fontSize="9"
                      fontWeight={isActive ? '700' : '500'}
                      textAnchor="middle"
                      fill={isActive ? 'var(--on-accent)' : 'var(--on-surface-subtle)'}
                    >
                      {key.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Black keys */}
            {blackKeys.map((key) => {
              const isActive = key.midi === playbackMidi;
              const isTonic = key.midi === tonicMidi;
              return (
                <g
                  key={key.midi}
                  data-midi={key.midi}
                  data-active={isActive ? 'true' : 'false'}
                  data-tonic={isTonic ? 'true' : 'false'}
                  className={onKeyClick ? 'piano-key-clickable' : undefined}
                  onClick={onKeyClick ? () => onKeyClick(key.midi) : undefined}
                >
                  <rect
                    x={key.x}
                    y={0}
                    width={key.width}
                    height={key.height}
                    rx="2.5"
                    fill={isActive ? 'var(--accent)' : 'var(--on-surface)'}
                    stroke={isTonic ? 'var(--accent)' : 'var(--on-surface)'}
                    strokeWidth={isTonic ? '1.8' : '1'}
                  />
                  {isTonic && (
                    <circle
                      cx={key.x + key.width / 2}
                      cy={key.height - 10}
                      r="3"
                      fill={isActive ? 'var(--on-accent)' : 'var(--accent)'}
                    />
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <div className="diagram-footer">
        <p className="diagram-legend">
          <span className="legend-swatch legend-swatch-accent" aria-hidden="true" />
          <span>Active Note</span>
          <span aria-hidden="true">·</span>
          <span className="legend-swatch legend-swatch-soft" aria-hidden="true" />
          <span>Sa (Tonic)</span>
        </p>
      </div>
    </div>
  );
}
