import { useEffect, useId, useState } from 'react';
import { AlertCircle, CheckCircle2, Gauge, Mic, MicOff, Sparkles, X } from 'lucide-react';
import type { FluteProfile, NotationMode, ResolvedNote } from '../music/types';
import type { FluteDetectionResult, MicPitchReading } from '../audio/types';
import { SwaraText, formatFluteProfileLabel } from './SwaraText';

export type MicTunerTab = 'detect' | 'tuner';

export interface MicTunerModalProps {
  isOpen: boolean;
  onClose: () => void;
  isListening: boolean;
  onStartMic: () => Promise<void> | void;
  onStopMic: () => void;
  reading: MicPitchReading | null;
  micError?: string | null;
  detectionProgress?: number;
  detectedFlute?: FluteDetectionResult | null;
  onUseDetectedFlute: (profile: FluteProfile) => void;
  targetNote?: ResolvedNote | null;
  notation?: NotationMode;
  initialTab?: MicTunerTab;
}

function getTargetLabel(note: ResolvedNote, notation: NotationMode): string {
  if (notation === 'devanagari') return note.devanagariLabel;
  if (notation === 'english') return note.englishLabel;
  return note.westernNote;
}

function getTargetFeedback(
  readingFreq: number,
  targetFreq: number,
): { status: 'match' | 'sharp' | 'flat'; cents: number; message: string } {
  const cents = Math.round(1200 * Math.log2(readingFreq / targetFreq));
  if (Math.abs(cents) <= 12) {
    return { status: 'match', cents, message: 'Match!' };
  }
  if (cents > 12) {
    return { status: 'sharp', cents, message: 'Blow softer (sharp)' };
  }
  return { status: 'flat', cents, message: 'Blow firmer (flat)' };
}

export function MicTunerModal({
  isOpen,
  onClose,
  isListening,
  onStartMic,
  onStopMic,
  reading,
  micError = null,
  detectionProgress = 0,
  detectedFlute = null,
  onUseDetectedFlute,
  targetNote = null,
  notation = 'devanagari',
  initialTab = 'detect',
}: MicTunerModalProps) {
  const titleId = useId();
  const [activeTab, setActiveTab] = useState<MicTunerTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const clampedDetectPct = Math.max(0, Math.min(100, Math.round(detectionProgress)));
  const centsOff = reading ? Math.max(-50, Math.min(50, Math.round(reading.centsOff))) : 0;
  const needlePercent = ((centsOff + 50) / 100) * 100;
  const isInTune = reading !== null && Math.abs(reading.centsOff) <= 12;

  const targetFeedback =
    reading && targetNote && reading.freq > 0 && targetNote.playbackFreq > 0
      ? getTargetFeedback(reading.freq, targetNote.playbackFreq)
      : null;

  return (
    <div
      className="modal-backdrop no-print"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog modal-dialog-tuner"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="modal-header">
          <div className="modal-title-group">
            <Gauge size={18} className="modal-title-icon" aria-hidden="true" />
            <h2 id={titleId} className="modal-title">
              Flute Detector &amp; Live Tuner
            </h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close Tuner dialog"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-tabs" role="tablist" aria-label="Tuner mode">
          <button
            type="button"
            role="tab"
            className={`modal-tab${activeTab === 'detect' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'detect'}
            onClick={() => setActiveTab('detect')}
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>Detect My Flute Scale</span>
          </button>
          <button
            type="button"
            role="tab"
            className={`modal-tab${activeTab === 'tuner' ? ' is-active' : ''}`}
            aria-selected={activeTab === 'tuner'}
            onClick={() => setActiveTab('tuner')}
          >
            <Gauge size={15} aria-hidden="true" />
            <span>Live Swara Tuner</span>
          </button>
        </div>

        <div className="modal-body">
          {activeTab === 'detect' && (
            <div className="tuner-pane">
              <ol className="wizard-steps">
                <li>
                  <span className="wizard-step-num">1</span>
                  <span>
                    Cover top 3 holes (<code>L1, L2, L3</code>)
                  </span>
                </li>
                <li>
                  <span className="wizard-step-num">2</span>
                  <span>
                    Leave bottom 3 open (<code>R1, R2, R3</code>)
                  </span>
                </li>
                <li>
                  <span className="wizard-step-num">3</span>
                  <span>Blow gently for 2 seconds</span>
                </li>
              </ol>

              <div className="detect-live-card">
                <div className="detect-readout-row">
                  <div>
                    <span className="control-label">Live Pitch</span>
                    <div className="detect-note-value" data-testid="detect-live-note">
                      {reading ? reading.westernNote : '—'}
                    </div>
                  </div>
                  <div className="detect-hz-value">
                    {reading ? `${reading.freq.toFixed(1)} Hz` : 'Waiting for blow…'}
                  </div>
                </div>

                <div className="modal-progress-header">
                  <span className="modal-progress-stage">
                    {detectedFlute
                      ? 'Scale locked!'
                      : isListening
                        ? 'Hold steady to lock flute Sa…'
                        : 'Tap Start Mic to begin calibration'}
                  </span>
                  <span className="modal-progress-pct">{clampedDetectPct}%</span>
                </div>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-label="Calibration stability"
                  aria-valuenow={clampedDetectPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`progress-fill${detectedFlute ? ' is-success' : ''}`}
                    style={{ width: `${clampedDetectPct}%` }}
                  />
                </div>
              </div>

              {detectedFlute && (
                <div className="detected-flute-card" data-testid="detected-flute-card">
                  <div className="detected-flute-info">
                    <div className="detected-flute-badge">
                      <CheckCircle2 size={15} aria-hidden="true" />
                      <span>
                        Detected Sa: {detectedFlute.westernNote} ({detectedFlute.freq.toFixed(1)}{' '}
                        Hz)
                      </span>
                    </div>
                    <strong className="detected-flute-name">
                      {formatFluteProfileLabel(detectedFlute.suggestedProfile)}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onUseDetectedFlute(detectedFlute.suggestedProfile)}
                  >
                    Use This Flute
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'tuner' && (
            <div className="tuner-pane">
              <div className="tuner-readout-hero">
                <span
                  className={`tuner-note-big${isInTune ? ' is-in-tune' : ''}`}
                  data-testid="tuner-detected-note"
                >
                  {reading ? reading.westernNote : '—'}
                </span>
                <div className="tuner-meta-row">
                  <span data-testid="tuner-detected-hz">
                    {reading ? `${reading.freq.toFixed(1)} Hz` : '0.0 Hz'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={isInTune ? 'tuner-cents-good' : 'tuner-cents-off'}>
                    {reading
                      ? `${centsOff > 0 ? '+' : ''}${centsOff}¢`
                      : 'Start mic to tune'}
                  </span>
                </div>
              </div>

              <div className="cents-meter" aria-label="Pitch accuracy cents meter">
                <div className="cents-meter-labels">
                  <span>-50¢ Flat</span>
                  <span className="cents-center-label">0¢ In Tune</span>
                  <span>+50¢ Sharp</span>
                </div>
                <div className="cents-track">
                  <div className="cents-in-tune-zone" aria-hidden="true" />
                  <div className="cents-center-tick" aria-hidden="true" />
                  {reading && (
                    <div
                      className={`cents-needle${isInTune ? ' is-in-tune' : ''}`}
                      style={{ left: `${needlePercent}%` }}
                      data-testid="tuner-cents-needle"
                    />
                  )}
                </div>
              </div>

              {targetNote && (
                <div className="tuner-target-card" data-testid="tuner-target-card">
                  <div className="tuner-target-info">
                    <span className="control-label">Target Swara</span>
                    <div className="tuner-target-note">
                      <SwaraText
                        label={getTargetLabel(targetNote, notation)}
                        isDevanagari={notation === 'devanagari'}
                      />
                      <span className="tuner-target-sub">
                        {targetNote.westernNote} · {targetNote.playbackFreq.toFixed(1)} Hz
                      </span>
                    </div>
                  </div>

                  {targetFeedback && (
                    <span
                      className={`tuner-feedback-badge feedback-${targetFeedback.status}`}
                      data-testid="tuner-target-feedback"
                    >
                      {targetFeedback.message}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {micError && (
            <div className="modal-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{micError}</span>
            </div>
          )}

          <div className="modal-actions">
            {isListening ? (
              <button type="button" className="btn-danger" onClick={onStopMic}>
                <MicOff size={16} aria-hidden="true" />
                <span>Stop Mic</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary"
                onClick={() => void onStartMic()}
              >
                <Mic size={16} aria-hidden="true" />
                <span>Start Mic</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
