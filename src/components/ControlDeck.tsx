import { Play, Printer, Square } from 'lucide-react';

export interface ControlDeckProps {
  isPlaying: boolean;
  bpm: number;
  minBpm?: number;
  maxBpm?: number;
  onTogglePlay: () => void;
  onBpmChange: (bpm: number) => void;
  onPrint: () => void;
}

export function ControlDeck({
  isPlaying,
  bpm,
  minBpm = 40,
  maxBpm = 160,
  onTogglePlay,
  onBpmChange,
  onPrint,
}: ControlDeckProps) {
  return (
    <section className="control-deck no-print" aria-label="Playback and tempo controls">
      <div className="control-deck-main">
        <button
          type="button"
          className={`btn-primary play-toggle-btn${isPlaying ? ' is-playing' : ''}`}
          onClick={onTogglePlay}
          aria-pressed={isPlaying}
        >
          {isPlaying ? (
            <>
              <Square size={16} fill="currentColor" aria-hidden="true" />
              <span>Stop</span>
            </>
          ) : (
            <>
              <Play size={16} fill="currentColor" aria-hidden="true" />
              <span>Play Section</span>
            </>
          )}
        </button>

        <div className="tempo-control">
          <div className="tempo-header">
            <label htmlFor="studio-bpm-slider" className="tempo-label">
              Tempo
            </label>
            <span className="tempo-note">Pitch stays constant</span>
            <output htmlFor="studio-bpm-slider" className="tempo-readout">
              {bpm} BPM
            </output>
          </div>
          <input
            id="studio-bpm-slider"
            className="tempo-slider"
            type="range"
            min={minBpm}
            max={maxBpm}
            step={2}
            value={bpm}
            onChange={(e) => onBpmChange(Number(e.target.value))}
          />
        </div>

        <button
          type="button"
          className="btn-secondary print-btn"
          onClick={onPrint}
          title="Print clean Sargam notation sheet"
        >
          <Printer size={16} aria-hidden="true" />
          <span>Print Chart</span>
        </button>
      </div>

      <p className="shortcuts-hint">
        <kbd>Space</kbd> Play/Stop <span aria-hidden="true">·</span> <kbd>←</kbd>/<kbd>→</kbd> Step notes
      </p>
    </section>
  );
}
