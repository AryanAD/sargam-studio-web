import { Download, Loader2, Play, Printer, Square } from 'lucide-react';

export interface ControlDeckProps {
  isPlaying: boolean;
  bpm: number;
  minBpm?: number;
  maxBpm?: number;
  onTogglePlay: () => void;
  onBpmChange: (bpm: number) => void;
  onDownloadPdf?: () => void;
  isExportingPdf?: boolean;
  exportStatus?: string | null;
  onPrint?: () => void;
}

export function ControlDeck({
  isPlaying,
  bpm,
  minBpm = 40,
  maxBpm = 160,
  onTogglePlay,
  onBpmChange,
  onDownloadPdf,
  isExportingPdf = false,
  exportStatus = null,
  onPrint,
}: ControlDeckProps) {
  const handlePdfAction = () => {
    if (onDownloadPdf) {
      onDownloadPdf();
    } else if (onPrint) {
      onPrint();
    }
  };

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

        <div className="control-deck-export">
          <button
            type="button"
            className="btn-secondary pdf-btn"
            onClick={handlePdfAction}
            disabled={isExportingPdf}
            title="Download clean Sargam notation PDF"
          >
            {isExportingPdf ? (
              <>
                <Loader2 size={16} className="spin-icon" aria-hidden="true" />
                <span>Exporting PDF…</span>
              </>
            ) : (
              <>
                <Download size={16} aria-hidden="true" />
                <span>Download PDF</span>
              </>
            )}
          </button>

          {onPrint && (
            <button
              type="button"
              className="icon-button print-icon-btn"
              onClick={onPrint}
              aria-label="Print Sargam chart"
              title="Print Sargam chart"
            >
              <Printer size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="control-deck-footer">
        <p className="shortcuts-hint">
          <kbd>Space</kbd> Play/Stop <span aria-hidden="true">·</span> <kbd>←</kbd>/<kbd>→</kbd>{' '}
          Step notes
        </p>

        {exportStatus && (
          <span className="export-status-pill" role="status" aria-live="polite">
            {exportStatus}
          </span>
        )}
      </div>
    </section>
  );
}
