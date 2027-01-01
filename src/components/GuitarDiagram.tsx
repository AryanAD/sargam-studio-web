import type { GuitarPosition } from '../music/types';
import { SwaraText } from './SwaraText';

export interface GuitarDiagramProps {
  swaraLabel: string;
  westernNote: string;
  playbackFreq: number;
  position: GuitarPosition;
  isDevanagari?: boolean;
}

const STRINGS = [
  { num: 1, name: 'e', thickness: 1.1 },
  { num: 2, name: 'B', thickness: 1.4 },
  { num: 3, name: 'G', thickness: 1.7 },
  { num: 4, name: 'D', thickness: 2.1 },
  { num: 5, name: 'A', thickness: 2.5 },
  { num: 6, name: 'E', thickness: 2.9 },
] as const;

const FRET_COUNT = 12;
const NUT_X = 48;
const FRET_W = 40;
const TOP_Y = 24;
const STRING_GAP = 22;
const SINGLE_INLAY_FRETS = [3, 5, 7, 9];

export function GuitarDiagram({
  swaraLabel,
  westernNote,
  playbackFreq,
  position,
  isDevanagari = false,
}: GuitarDiagramProps) {
  const freqLabel = Number.isFinite(playbackFreq) ? `${playbackFreq.toFixed(1)} Hz` : '';
  const boardWidth = FRET_COUNT * FRET_W;
  const boardHeight = (STRINGS.length - 1) * STRING_GAP;
  const clampedFret = Math.max(0, Math.min(FRET_COUNT, position.fret));
  const activeStringY = TOP_Y + (position.stringNumber - 1) * STRING_GAP;
  const activeDotX =
    clampedFret === 0 ? NUT_X - 12 : NUT_X + (clampedFret - 0.5) * FRET_W;

  return (
    <div className="visualizer-card guitar-visualizer" data-testid="guitar-diagram">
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
          <span className="note-readout-summary">Standard Tuning (E A D G B e)</span>
        </div>
        <span className="breath-badge breath-focused" data-testid="guitar-tab-readout">
          String {position.stringNumber} ({position.stringName}) · Fret {position.fret}
        </span>
      </div>

      <div className="svg-frame">
        <svg
          className="guitar-svg"
          viewBox={`0 0 ${NUT_X + boardWidth + 16} ${TOP_Y + boardHeight + 34}`}
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`Guitar fretboard highlighting String ${position.stringNumber} (${position.stringName}), Fret ${position.fret} for ${swaraLabel} (${westernNote})`}
        >
          {/* Fretboard background */}
          <rect
            x={NUT_X}
            y={TOP_Y - 6}
            width={boardWidth}
            height={boardHeight + 12}
            rx="4"
            fill="var(--bg-subtle)"
            stroke="var(--border-strong)"
            strokeWidth="1.2"
          />

          {/* Fret inlay markers */}
          {SINGLE_INLAY_FRETS.map((f) => (
            <circle
              key={`inlay-${f}`}
              cx={NUT_X + (f - 0.5) * FRET_W}
              cy={TOP_Y + boardHeight / 2}
              r="4"
              fill="var(--border-strong)"
              opacity="0.65"
            />
          ))}
          <circle
            cx={NUT_X + 11.5 * FRET_W}
            cy={TOP_Y + STRING_GAP * 1.5}
            r="4"
            fill="var(--border-strong)"
            opacity="0.65"
          />
          <circle
            cx={NUT_X + 11.5 * FRET_W}
            cy={TOP_Y + STRING_GAP * 3.5}
            r="4"
            fill="var(--border-strong)"
            opacity="0.65"
          />

          {/* Nut */}
          <rect
            x={NUT_X - 3}
            y={TOP_Y - 6}
            width="5"
            height={boardHeight + 12}
            rx="1.5"
            fill="var(--on-surface)"
          />

          {/* Fret wires & fret numbers */}
          {Array.from({ length: FRET_COUNT }, (_, i) => {
            const fretNum = i + 1;
            const x = NUT_X + fretNum * FRET_W;
            return (
              <g key={`fret-${fretNum}`}>
                <line
                  x1={x}
                  y1={TOP_Y - 6}
                  x2={x}
                  y2={TOP_Y + boardHeight + 6}
                  stroke="var(--border-strong)"
                  strokeWidth="1.4"
                />
                <text
                  x={x - FRET_W / 2}
                  y={TOP_Y + boardHeight + 24}
                  fontSize="11"
                  fontWeight={clampedFret === fretNum ? '700' : '500'}
                  textAnchor="middle"
                  fill={
                    clampedFret === fretNum
                      ? 'var(--accent)'
                      : 'var(--on-surface-subtle)'
                  }
                >
                  {fretNum}
                </text>
              </g>
            );
          })}

          {/* 6 Strings */}
          {STRINGS.map((str, idx) => {
            const y = TOP_Y + idx * STRING_GAP;
            const isTargetString = str.num === position.stringNumber;
            return (
              <g key={`str-${str.num}`}>
                <text
                  x="16"
                  y={y + 4}
                  fontSize="12"
                  fontWeight={isTargetString ? '700' : '500'}
                  textAnchor="middle"
                  fill={isTargetString ? 'var(--accent)' : 'var(--on-surface-muted)'}
                >
                  {str.name}
                </text>
                <line
                  x1={NUT_X}
                  y1={y}
                  x2={NUT_X + boardWidth}
                  y2={y}
                  stroke={isTargetString ? 'var(--accent)' : 'var(--on-surface-subtle)'}
                  strokeWidth={str.thickness}
                  opacity={isTargetString ? 0.95 : 0.7}
                />
              </g>
            );
          })}

          {/* Active GuitarPosition marker */}
          <g
            data-testid="guitar-active-dot"
            data-string={position.stringNumber}
            data-fret={position.fret}
          >
            {clampedFret === 0 ? (
              <circle
                cx={activeDotX}
                cy={activeStringY}
                r="8.5"
                fill="var(--bg-elevated)"
                stroke="var(--accent)"
                strokeWidth="3"
              />
            ) : (
              <circle
                cx={activeDotX}
                cy={activeStringY}
                r="10.5"
                fill="var(--accent)"
                stroke="var(--bg-elevated)"
                strokeWidth="2"
              />
            )}
            <text
              x={activeDotX}
              y={activeStringY + 3.8}
              fontSize="10.5"
              fontWeight="700"
              textAnchor="middle"
              fill={clampedFret === 0 ? 'var(--accent)' : 'var(--on-accent)'}
            >
              {position.fret}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
