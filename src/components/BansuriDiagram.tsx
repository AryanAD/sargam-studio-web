import type {
  BansuriFingering,
  BansuriFingeringMode,
  BreathPressure,
  FluteProfile,
  HoleState,
} from '../music/types';
import { SwaraText, formatFluteProfileLabel } from './SwaraText';

export interface BansuriDiagramProps {
  swaraLabel: string;
  westernNote: string;
  playbackFreq: number;
  fingering: BansuriFingering;
  fluteProfile?: FluteProfile;
  fingeringMode?: BansuriFingeringMode;
  isDevanagari?: boolean;
}

const HOLE_POSITIONS = [
  { x: 162, label: 'L1' },
  { x: 210, label: 'L2' },
  { x: 258, label: 'L3' },
  { x: 342, label: 'R1' },
  { x: 390, label: 'R2' },
  { x: 438, label: 'R3' },
] as const;

const HOLE_CY = 52;
const HOLE_R = 11.5;

function summarizeHoles(holes: readonly HoleState[]): string {
  const closed = holes.filter((h) => h === 1).length;
  const half = holes.filter((h) => h === 0.5).length;

  if (closed === 6) return 'All 6 holes closed';
  if (closed === 0 && half === 0) return 'All 6 holes open';
  const parts: string[] = [];
  if (closed > 0) parts.push(`${closed} closed`);
  if (half > 0) parts.push(`${half} half-hole`);
  return parts.join(' · ');
}

function breathClassName(breath: BreathPressure): string {
  switch (breath) {
    case 'Soft':
      return 'breath-badge breath-soft';
    case 'Steady':
      return 'breath-badge breath-steady';
    case 'Light':
      return 'breath-badge breath-light';
    case 'Focused':
      return 'breath-badge breath-focused';
    case 'Faster':
      return 'breath-badge breath-faster';
  }
}

function holeStateLabel(state: HoleState): 'closed' | 'half' | 'open' {
  if (state === 1) return 'closed';
  if (state === 0.5) return 'half';
  return 'open';
}

export function BansuriDiagram({
  swaraLabel,
  westernNote,
  playbackFreq,
  fingering,
  fluteProfile,
  fingeringMode,
  isDevanagari = false,
}: BansuriDiagramProps) {
  const holeSummary = summarizeHoles(fingering.holes);
  const freqLabel = Number.isFinite(playbackFreq) ? `${playbackFreq.toFixed(1)} Hz` : '';
  const modeLabel =
    fingeringMode === 'beginner_6_closed'
      ? '6-Closed Sa'
      : fingeringMode === 'hindustani_3_closed'
        ? '3-Closed Sa'
        : null;

  return (
    <div className="visualizer-card bansuri-visualizer" data-testid="bansuri-diagram">
      <div className="note-readout">
        <SwaraText
          label={swaraLabel}
          isDevanagari={isDevanagari}
          className="note-readout-primary"
          testId="bansuri-swara"
        />
        <div className="note-readout-details">
          <span className="note-readout-pitch">
            {westernNote}
            {freqLabel ? ` · ${freqLabel}` : ''}
          </span>
          <span className="note-readout-summary">{holeSummary}</span>
        </div>
        <span className={breathClassName(fingering.breath)} data-testid="bansuri-breath">
          {fingering.breath} breath
        </span>
      </div>

      <div className="svg-frame">
        <svg
          className="bansuri-svg"
          viewBox="0 0 540 106"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label={`Bansuri fingering for ${swaraLabel} (${westernNote}): ${holeSummary}, ${fingering.breath} breath`}
        >
          {/* Bamboo flute tube */}
          <rect
            x="20"
            y="30"
            width="500"
            height="44"
            rx="22"
            fill="var(--bamboo-body)"
            stroke="var(--bamboo-stroke)"
            strokeWidth="2"
          />

          {/* Decorative silk thread bindings */}
          <rect x="44" y="30" width="6" height="44" fill="var(--bamboo-bind)" opacity="0.85" />
          <rect x="112" y="30" width="5" height="44" fill="var(--bamboo-bind)" opacity="0.85" />
          <rect x="296" y="30" width="5" height="44" fill="var(--bamboo-bind)" opacity="0.7" />
          <rect x="476" y="30" width="6" height="44" fill="var(--bamboo-bind)" opacity="0.85" />

          {/* Blowing hole (embouchure) */}
          <circle
            cx="78"
            cy={HOLE_CY}
            r="9.5"
            fill="var(--bg-elevated)"
            stroke="var(--bamboo-stroke)"
            strokeWidth="2"
          />
          <text
            x="78"
            y="94"
            fontSize="11.5"
            fontWeight="600"
            textAnchor="middle"
            fill="var(--on-surface-muted)"
          >
            Blow
          </text>

          {/* Left / Right hand divider */}
          <line
            x1="298.5"
            y1="20"
            x2="298.5"
            y2="84"
            stroke="var(--border-strong)"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />

          {/* 6 Finger holes: L1 L2 L3 | R1 R2 R3 */}
          {HOLE_POSITIONS.map((pos, idx) => {
            const state: HoleState = fingering.holes[idx] ?? 0;
            const kind = holeStateLabel(state);
            return (
              <g
                key={pos.label}
                data-hole-index={idx}
                data-hole-name={pos.label}
                data-hole-state={kind}
              >
                <text
                  x={pos.x}
                  y="19"
                  fontSize="12"
                  fontWeight="600"
                  textAnchor="middle"
                  fill="var(--on-surface-muted)"
                >
                  {pos.label}
                </text>

                {state === 1 && (
                  <circle
                    cx={pos.x}
                    cy={HOLE_CY}
                    r={HOLE_R}
                    fill="var(--on-surface)"
                    stroke="var(--on-surface)"
                    strokeWidth="2"
                  />
                )}

                {state === 0 && (
                  <circle
                    cx={pos.x}
                    cy={HOLE_CY}
                    r={HOLE_R}
                    fill="var(--bg-elevated)"
                    stroke="var(--on-surface)"
                    strokeWidth="2"
                  />
                )}

                {state === 0.5 && (
                  <>
                    <circle
                      cx={pos.x}
                      cy={HOLE_CY}
                      r={HOLE_R}
                      fill="var(--bg-elevated)"
                      stroke="var(--on-surface)"
                      strokeWidth="2"
                    />
                    <path
                      d={`M ${pos.x} ${HOLE_CY - HOLE_R} A ${HOLE_R} ${HOLE_R} 0 0 0 ${pos.x} ${HOLE_CY + HOLE_R} Z`}
                      fill="var(--on-surface)"
                      data-testid={`half-hole-semicircle-${pos.label}`}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* Hand group captions */}
          <text
            x="210"
            y="94"
            fontSize="11"
            textAnchor="middle"
            fill="var(--on-surface-subtle)"
          >
            Left Hand
          </text>
          <text
            x="390"
            y="94"
            fontSize="11"
            textAnchor="middle"
            fill="var(--on-surface-subtle)"
          >
            Right Hand
          </text>
        </svg>
      </div>

      <div className="diagram-footer">
        <p className="diagram-legend">
          <span>● Closed</span>
          <span aria-hidden="true">·</span>
          <span>◐ Half-hole (15–25% vent)</span>
          <span aria-hidden="true">·</span>
          <span>○ Open</span>
        </p>
        {(fluteProfile || modeLabel) && (
          <p className="diagram-meta">
            {fluteProfile ? formatFluteProfileLabel(fluteProfile) : ''}
            {fluteProfile && modeLabel ? ' · ' : ''}
            {modeLabel ?? ''}
          </p>
        )}
      </div>
    </div>
  );
}
