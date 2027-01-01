import type { HoleState, RecorderFingering } from '../music/types';
import { SwaraText } from './SwaraText';

export interface RecorderDiagramProps {
  swaraLabel: string;
  westernNote: string;
  playbackFreq: number;
  fingering: RecorderFingering;
  isDevanagari?: boolean;
}

const FRONT_HOLE_Y = [92, 122, 152, 192, 222, 252, 282] as const;
const BODY_CX = 82;
const HOLE_R = 8.5;
const THUMB_CX = 38;
const THUMB_CY = 88;

function renderHole(cx: number, cy: number, r: number, state: HoleState, id: string) {
  const kind = state === 1 ? 'closed' : state === 0.5 ? 'half' : 'open';
  return (
    <g key={id} data-hole-name={id} data-hole-state={kind}>
      {state === 1 && (
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="var(--on-surface)"
          stroke="var(--on-surface)"
          strokeWidth="1.75"
        />
      )}
      {state === 0 && (
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="var(--bg-elevated)"
          stroke="var(--on-surface)"
          strokeWidth="1.75"
        />
      )}
      {state === 0.5 && (
        <>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="var(--bg-elevated)"
            stroke="var(--on-surface)"
            strokeWidth="1.75"
          />
          <path
            d={`M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} Z`}
            fill="var(--on-surface)"
          />
        </>
      )}
    </g>
  );
}

export function RecorderDiagram({
  swaraLabel,
  westernNote,
  playbackFreq,
  fingering,
  isDevanagari = false,
}: RecorderDiagramProps) {
  const freqLabel = Number.isFinite(playbackFreq) ? `${playbackFreq.toFixed(1)} Hz` : '';
  const octaveLabel =
    fingering.octave === 'high'
      ? 'High Register'
      : fingering.octave === 'mid'
        ? 'Mid Register'
        : 'Low Register';

  return (
    <div className="visualizer-card recorder-visualizer" data-testid="recorder-diagram">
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
          <span className="note-readout-summary">Baroque Soprano Recorder · {octaveLabel}</span>
        </div>
        <span className="breath-badge breath-steady">{octaveLabel}</span>
      </div>

      <div className="svg-frame recorder-svg-frame">
        <svg
          className="recorder-svg"
          viewBox="0 0 156 324"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`Baroque recorder fingering for ${swaraLabel} (${westernNote}), ${octaveLabel}`}
        >
          {/* Recorder mouthpiece & body */}
          <path
            d="M 68 12 L 96 12 L 99 54 L 101 286 L 108 310 L 56 310 L 63 286 L 65 54 Z"
            fill="var(--bamboo-body)"
            stroke="var(--bamboo-stroke)"
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Labium window */}
          <rect
            x="74"
            y="38"
            width="16"
            height="12"
            rx="2"
            fill="var(--bg-elevated)"
            stroke="var(--bamboo-stroke)"
            strokeWidth="1.4"
          />

          {/* Joint ring */}
          <line x1="63" y1="172" x2="101" y2="172" stroke="var(--bamboo-bind)" strokeWidth="2.5" />

          {/* Back Thumb hole (T) */}
          <line
            x1={THUMB_CX + HOLE_R + 2}
            y1={THUMB_CY}
            x2="65"
            y2={THUMB_CY}
            stroke="var(--border-strong)"
            strokeWidth="1.25"
            strokeDasharray="3 2"
          />
          <text
            x={THUMB_CX}
            y={THUMB_CY - 14}
            fontSize="11"
            fontWeight="600"
            textAnchor="middle"
            fill="var(--on-surface-muted)"
          >
            Thumb
          </text>
          {renderHole(THUMB_CX, THUMB_CY, HOLE_R, fingering.thumb, 'T')}

          {/* 7 Front holes */}
          {FRONT_HOLE_Y.map((cy, idx) => {
            const state: HoleState = fingering.holes[idx] ?? 0;
            const holeNum = idx + 1;
            return (
              <g key={holeNum}>
                {renderHole(BODY_CX, cy, HOLE_R, state, `F${holeNum}`)}
                <text
                  x="118"
                  y={cy + 4}
                  fontSize="11"
                  fontWeight="600"
                  fill="var(--on-surface-muted)"
                >
                  {holeNum}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="diagram-footer">
        <p className="diagram-legend">
          <span>● Closed</span>
          <span aria-hidden="true">·</span>
          <span>◐ Half-hole (pinch)</span>
          <span aria-hidden="true">·</span>
          <span>○ Open</span>
        </p>
      </div>
    </div>
  );
}
