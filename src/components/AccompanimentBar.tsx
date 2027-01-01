import { Drum, Radio, Volume2 } from 'lucide-react';
import type { TaalId, TanpuraTuning } from '../music/types';

export interface AccompanimentBarProps {
  tanpuraEnabled: boolean;
  tanpuraTuning: TanpuraTuning;
  tonicLabel: string;
  tanpuraVolumeDb: number;
  onToggleTanpura: () => void;
  onTanpuraTuningChange: (tuning: TanpuraTuning) => void;
  onTanpuraVolumeChange: (volumeDb: number) => void;
  taal: TaalId;
  taalVolumeDb: number;
  onTaalChange: (taal: TaalId) => void;
  onTaalVolumeChange: (volumeDb: number) => void;
  isLoadingSamples?: boolean;
}

const TANPURA_TUNINGS: ReadonlyArray<{ id: TanpuraTuning; label: string }> = [
  { id: 'pa_sa', label: 'Pa-Sa' },
  { id: 'ma_sa', label: 'Ma-Sa' },
  { id: 'ni_sa', label: 'Ni-Sa' },
];

const TAAL_OPTIONS: ReadonlyArray<{ id: TaalId; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'metronome', label: '4/4 Metronome' },
  { id: 'keherwa', label: 'Keherwa' },
  { id: 'dadra', label: 'Dadra' },
  { id: 'teentaal', label: 'Teentaal' },
  { id: 'rupak', label: 'Rupak' },
];

export function AccompanimentBar({
  tanpuraEnabled,
  tanpuraTuning,
  tonicLabel,
  tanpuraVolumeDb,
  onToggleTanpura,
  onTanpuraTuningChange,
  onTanpuraVolumeChange,
  taal,
  taalVolumeDb,
  onTaalChange,
  onTaalVolumeChange,
  isLoadingSamples = false,
}: AccompanimentBarProps) {
  return (
    <section
      className="accompaniment-bar no-print"
      aria-label="Acoustic Tanpura drone and Acoustic Tabla rhythm accompaniment"
    >
      <div className="accompaniment-group">
        <div className="accompaniment-header">
          <button
            type="button"
            className={`toggle-pill${tanpuraEnabled ? ' is-active' : ''}`}
            aria-pressed={tanpuraEnabled}
            onClick={onToggleTanpura}
          >
            <Radio size={14} aria-hidden="true" />
            <span>Acoustic Tanpura</span>
          </button>

          <span className="tonic-chip" data-testid="tanpura-tonic-label">
            Sa-Pa drone · {tonicLabel}
          </span>

          <div className="accompaniment-vol">
            <Volume2 size={14} aria-hidden="true" />
            <input
              type="range"
              className="mini-slider"
              aria-label="Acoustic Tanpura volume"
              min={-36}
              max={0}
              step={1}
              value={tanpuraVolumeDb}
              onChange={(e) => onTanpuraVolumeChange(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="segmented-control" role="group" aria-label="Tanpura tuning">
          {TANPURA_TUNINGS.map((item) => {
            const active = tanpuraTuning === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`segmented-btn${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onTanpuraTuningChange(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="accompaniment-group">
        <div className="accompaniment-header">
          <span className="accompaniment-title">
            <Drum size={15} aria-hidden="true" />
            <span>Acoustic Tabla</span>
          </span>

          {isLoadingSamples && (
            <span
              className="sample-loading-pill"
              role="status"
              aria-live="polite"
              data-testid="accompaniment-loading-pill"
            >
              <span className="sample-loading-dot" aria-hidden="true" />
              <span>Loading sounds…</span>
            </span>
          )}

          <div className="accompaniment-vol">
            <Volume2 size={14} aria-hidden="true" />
            <input
              type="range"
              className="mini-slider"
              aria-label="Acoustic Tabla volume"
              min={-36}
              max={0}
              step={1}
              value={taalVolumeDb}
              onChange={(e) => onTaalVolumeChange(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="segmented-control taal-segmented" role="group" aria-label="Acoustic Tabla rhythm pattern">
          {TAAL_OPTIONS.map((item) => {
            const active = taal === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`segmented-btn${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onTaalChange(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
