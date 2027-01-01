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
}

const TANPURA_TUNINGS: ReadonlyArray<{ id: TanpuraTuning; label: string }> = [
  { id: 'pa_sa', label: 'Pa-Sa' },
  { id: 'ma_sa', label: 'Ma-Sa' },
  { id: 'ni_sa', label: 'Ni-Sa' },
];

const TAAL_OPTIONS: ReadonlyArray<{ id: TaalId; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'metronome', label: '4/4' },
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
}: AccompanimentBarProps) {
  return (
    <section
      className="accompaniment-bar no-print"
      aria-label="Tanpura drone and Tabla rhythm accompaniment"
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
            <span>Tanpura</span>
          </button>

          <span className="tonic-chip" data-testid="tanpura-tonic-label">
            Sa: {tonicLabel}
          </span>

          <div className="accompaniment-vol">
            <Volume2 size={14} aria-hidden="true" />
            <input
              type="range"
              className="mini-slider"
              aria-label="Tanpura volume"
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
            <span>Tabla / Rhythm</span>
          </span>

          <div className="accompaniment-vol">
            <Volume2 size={14} aria-hidden="true" />
            <input
              type="range"
              className="mini-slider"
              aria-label="Tabla rhythm volume"
              min={-36}
              max={0}
              step={1}
              value={taalVolumeDb}
              onChange={(e) => onTaalVolumeChange(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="segmented-control taal-segmented" role="group" aria-label="Tabla rhythm pattern">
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
