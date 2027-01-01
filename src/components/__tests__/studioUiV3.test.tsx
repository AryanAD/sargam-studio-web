import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FluteProfile, ResolvedNote } from '../../music/types';
import type { FluteDetectionResult, MicPitchReading } from '../../audio/types';
import { AccompanimentBar } from '../AccompanimentBar';
import { AddSongModal } from '../AddSongModal';
import { ControlDeck } from '../ControlDeck';
import { HeaderBar } from '../HeaderBar';
import { MicTunerModal } from '../MicTunerModal';
import { SourceEmbedBar } from '../SourceEmbedBar';

afterEach(() => {
  cleanup();
  try {
    if (typeof window.localStorage?.clear === 'function') {
      window.localStorage.clear();
    }
  } catch {
    // Ignore jsdom/Node localStorage stub errors
  }
});

const SAMPLE_FLUTE: FluteProfile = {
  id: 'bansuri_d6_soprano',
  name: 'D6 Soprano Bansuri (~10 in)',
  saMidi: 86,
  lengthInches: '~10 in',
  isCustom: true,
};

const SAMPLE_TARGET_NOTE: ResolvedNote = {
  event: {
    id: 'n1',
    swaraKey: 'S',
    midi: 67,
    freq: 392.0,
    beats: 1,
    startBeat: 0,
  },
  swaraKey: 'S',
  relSemitones: 0,
  playbackMidi: 67,
  playbackFreq: 392.0,
  westernNote: 'G4',
  devanagariLabel: 'सा',
  englishLabel: 'S',
  bansuri: {
    swaraKey: 'S',
    holes: [1, 1, 1, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
};

describe('AddSongModal', () => {
  it('switches across Upload, Record, and Link/AI tabs and submits file & link callbacks', () => {
    const onClose = vi.fn();
    const onTranscribeFile = vi.fn();
    const onGenerateFromLink = vi.fn();
    const onImportJson = vi.fn();

    render(
      <AddSongModal
        isOpen
        onClose={onClose}
        onTranscribeFile={onTranscribeFile}
        onGenerateFromLink={onGenerateFromLink}
        onImportJson={onImportJson}
        progress={45}
        progressStage="Detecting pitch contour…"
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '45');
    expect(screen.getByText('Detecting pitch contour…')).toBeInTheDocument();

    // Upload Audio tab
    const fileInput = screen.getByLabelText('Choose audio file');
    const audioFile = new File(['dummy-audio'], 'tum_hi_ho.mp3', { type: 'audio/mpeg' });
    fireEvent.change(fileInput, { target: { files: [audioFile] } });

    fireEvent.click(screen.getByRole('button', { name: 'Beginner' }));
    fireEvent.click(screen.getByRole('button', { name: /Convert to Sargam/i }));

    expect(onTranscribeFile).toHaveBeenCalledTimes(1);
    expect(onTranscribeFile).toHaveBeenCalledWith(audioFile, {
      title: 'tum hi ho',
      artist: undefined,
      difficulty: 'beginner',
    });

    // Switch to Link / AI tab
    fireEvent.click(screen.getByRole('tab', { name: /Link \/ AI/i }));
    const linkInput = screen.getByPlaceholderText(/Paste https:\/\/youtu\.be/i);

    fireEvent.change(linkInput, { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    expect(screen.getByTestId('detected-platform-chip')).toHaveTextContent('YouTube');

    fireEvent.change(linkInput, {
      target: { value: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' },
    });
    expect(screen.getByTestId('detected-platform-chip')).toHaveTextContent('Spotify');

    fireEvent.change(linkInput, { target: { value: 'Kesariya' } });
    expect(screen.getByTestId('detected-platform-chip')).toHaveTextContent('Song Query');

    const keyInput = screen.getByLabelText(/Gemini API Key/i);
    fireEvent.change(keyInput, { target: { value: 'AIzaTestKey123' } });
    expect(screen.getByText(/zero backend server/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Import JSON/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Generate Sargam Sheet/i }));
    expect(onGenerateFromLink).toHaveBeenCalledWith('Kesariya', 'AIzaTestKey123', 'beginner');

    // Escape closes modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('delegates API key storage to onSaveApiKey and resets stale form state when closed', () => {
    const onSaveApiKey = vi.fn();
    const { rerender } = render(
      <AddSongModal
        isOpen
        initialTab="link"
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        onGenerateFromLink={vi.fn()}
        onSaveApiKey={onSaveApiKey}
      />,
    );

    const linkInput = screen.getByPlaceholderText(/Paste https:\/\/youtu\.be/i);
    fireEvent.change(linkInput, { target: { value: 'Kesariya' } });
    expect(linkInput).toHaveValue('Kesariya');

    const keyInput = screen.getByLabelText(/Gemini API Key/i);
    fireEvent.change(keyInput, { target: { value: 'AIzaDelegatedKey' } });
    expect(onSaveApiKey).toHaveBeenCalledWith('AIzaDelegatedKey');

    // Close and reopen — stale linkInput should be cleared
    rerender(
      <AddSongModal
        isOpen={false}
        initialTab="link"
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        onGenerateFromLink={vi.fn()}
        onSaveApiKey={onSaveApiKey}
      />,
    );
    rerender(
      <AddSongModal
        isOpen
        initialTab="link"
        onClose={vi.fn()}
        onTranscribeFile={vi.fn()}
        onGenerateFromLink={vi.fn()}
        onSaveApiKey={onSaveApiKey}
      />,
    );

    expect(screen.getByPlaceholderText(/Paste https:\/\/youtu\.be/i)).toHaveValue('');
  });
});

describe('MicTunerModal', () => {
  it('displays 3-step flute detection wizard and triggers onUseDetectedFlute', () => {
    const onUseDetectedFlute = vi.fn();
    const detectedFlute: FluteDetectionResult = {
      freq: 1174.66,
      saMidi: 86,
      westernNote: 'D6',
      matchedProfileId: null,
      suggestedProfile: SAMPLE_FLUTE,
    };

    render(
      <MicTunerModal
        isOpen
        onClose={vi.fn()}
        isListening
        onStartMic={vi.fn()}
        onStopMic={vi.fn()}
        reading={{
          freq: 1174.7,
          clarity: 0.96,
          midi: 86,
          centsOff: 1,
          westernNote: 'D6',
          rms: 0.12,
        }}
        detectionProgress={100}
        detectedFlute={detectedFlute}
        onUseDetectedFlute={onUseDetectedFlute}
      />,
    );

    expect(screen.getByText(/Cover top 3 holes/i)).toBeInTheDocument();
    expect(screen.getByTestId('detected-flute-card')).toHaveTextContent('D6 Soprano Bansuri (~10 in)');

    fireEvent.click(screen.getByRole('button', { name: 'Use This Flute' }));
    expect(onUseDetectedFlute).toHaveBeenCalledWith(SAMPLE_FLUTE);
  });

  it('shows Live Swara Tuner cents meter and Match / sharp / flat guidance', () => {
    const baseReading: MicPitchReading = {
      freq: 392.0,
      clarity: 0.95,
      midi: 67,
      centsOff: 0,
      westernNote: 'G4',
      rms: 0.1,
    };

    const { rerender } = render(
      <MicTunerModal
        isOpen
        initialTab="tuner"
        onClose={vi.fn()}
        isListening
        onStartMic={vi.fn()}
        onStopMic={vi.fn()}
        reading={baseReading}
        onUseDetectedFlute={vi.fn()}
        targetNote={SAMPLE_TARGET_NOTE}
        notation="devanagari"
      />,
    );

    expect(screen.getByTestId('tuner-detected-note')).toHaveTextContent('G4');
    expect(screen.getByTestId('tuner-cents-needle')).toBeInTheDocument();
    expect(screen.getByTestId('tuner-target-feedback')).toHaveTextContent('Match!');

    rerender(
      <MicTunerModal
        isOpen
        initialTab="tuner"
        onClose={vi.fn()}
        isListening
        onStartMic={vi.fn()}
        onStopMic={vi.fn()}
        reading={{ ...baseReading, freq: 405.0, centsOff: 28 }}
        onUseDetectedFlute={vi.fn()}
        targetNote={SAMPLE_TARGET_NOTE}
      />,
    );
    expect(screen.getByTestId('tuner-target-feedback')).toHaveTextContent('Blow softer (sharp)');

    rerender(
      <MicTunerModal
        isOpen
        initialTab="tuner"
        onClose={vi.fn()}
        isListening
        onStartMic={vi.fn()}
        onStopMic={vi.fn()}
        reading={{ ...baseReading, freq: 380.0, centsOff: -28 }}
        onUseDetectedFlute={vi.fn()}
        targetNote={SAMPLE_TARGET_NOTE}
      />,
    );
    expect(screen.getByTestId('tuner-target-feedback')).toHaveTextContent('Blow firmer (flat)');
  });
});

describe('AccompanimentBar', () => {
  it('toggles Tanpura drone, tuning, and Tabla rhythm options', () => {
    const onToggleTanpura = vi.fn();
    const onTanpuraTuningChange = vi.fn();
    const onTaalChange = vi.fn();

    render(
      <AccompanimentBar
        tanpuraEnabled={false}
        tanpuraTuning="pa_sa"
        tonicLabel="G4"
        tanpuraVolumeDb={-16}
        onToggleTanpura={onToggleTanpura}
        onTanpuraTuningChange={onTanpuraTuningChange}
        onTanpuraVolumeChange={vi.fn()}
        taal="off"
        taalVolumeDb={-12}
        onTaalChange={onTaalChange}
        onTaalVolumeChange={vi.fn()}
      />,
    );

    expect(screen.getByTestId('tanpura-tonic-label')).toHaveTextContent('Sa: G4');

    const tanpuraBtn = screen.getByRole('button', { name: /Tanpura/i });
    expect(tanpuraBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(tanpuraBtn);
    expect(onToggleTanpura).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Ma-Sa' }));
    expect(onTanpuraTuningChange).toHaveBeenCalledWith('ma_sa');

    fireEvent.click(screen.getByRole('button', { name: 'Keherwa' }));
    expect(onTaalChange).toHaveBeenCalledWith('keherwa');
  });
});

describe('ControlDeck v0.3', () => {
  it('renders Download PDF button, exporting state, status toast, and Print icon', () => {
    const onDownloadPdf = vi.fn();
    const onPrint = vi.fn();

    const { rerender } = render(
      <ControlDeck
        isPlaying={false}
        bpm={84}
        onTogglePlay={vi.fn()}
        onBpmChange={vi.fn()}
        onDownloadPdf={onDownloadPdf}
        onPrint={onPrint}
        exportStatus="Saved PDF!"
      />,
    );

    const pdfBtn = screen.getByRole('button', { name: /Download PDF/i });
    fireEvent.click(pdfBtn);
    expect(onDownloadPdf).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Print Sargam chart/i }));
    expect(onPrint).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Saved PDF!')).toBeInTheDocument();

    rerender(
      <ControlDeck
        isPlaying={false}
        bpm={84}
        onTogglePlay={vi.fn()}
        onBpmChange={vi.fn()}
        onDownloadPdf={onDownloadPdf}
        isExportingPdf
      />,
    );
    const loadingBtn = screen.getByRole('button', { name: /Exporting PDF/i });
    expect(loadingBtn).toBeDisabled();
  });
});

describe('SourceEmbedBar', () => {
  it('returns null when embedUrl is absent and toggles sandboxed iframe when present', () => {
    const { container, rerender } = render(<SourceEmbedBar />);
    expect(container.firstChild).toBeNull();

    rerender(
      <SourceEmbedBar
        embedUrl="https://www.youtube-nocookie.com/embed/abc123"
        sourceUrl="https://youtu.be/abc123"
        sourcePlatform="youtube"
        songTitle="Kesariya"
      />,
    );

    expect(screen.queryByTestId('source-embed-frame-wrap')).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole('button', { name: /Show Original Song/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggleBtn);

    const iframe = screen.getByTitle(/Kesariya \(YouTube reference\)/i);
    expect(iframe).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/abc123');
    expect(iframe).toHaveAttribute('loading', 'lazy');
    expect(iframe).toHaveAttribute('allow', 'encrypted-media; picture-in-picture');

    fireEvent.click(screen.getByRole('button', { name: /Hide/i }));
    expect(screen.queryByTestId('source-embed-frame-wrap')).not.toBeInTheDocument();
  });
});

describe('HeaderBar v0.3 actions', () => {
  it('renders + Add Song, Tuner, Delete Song, and active key badge', () => {
    const onOpenAddSong = vi.fn();
    const onOpenTuner = vi.fn();
    const onDeleteSong = vi.fn();

    render(
      <HeaderBar
        songs={[{ id: 's1', title: 'My Song', artist: 'Me', detectedKey: 'D4' }]}
        selectedSongId="s1"
        onSelectSong={vi.fn()}
        instrument="bansuri"
        onSelectInstrument={vi.fn()}
        fluteProfiles={[SAMPLE_FLUTE]}
        selectedFluteId={SAMPLE_FLUTE.id}
        onSelectFlute={vi.fn()}
        fingeringMode="hindustani_3_closed"
        onSelectFingeringMode={vi.fn()}
        notation="devanagari"
        onSelectNotation={vi.fn()}
        autoTranspose
        onToggleAutoTranspose={vi.fn()}
        theme="light"
        onToggleTheme={vi.fn()}
        onOpenAddSong={onOpenAddSong}
        onOpenTuner={onOpenTuner}
        canDeleteSong
        onDeleteSong={onDeleteSong}
        activeKeyLabel="D6"
      />,
    );

    expect(screen.getByTestId('active-key-badge')).toHaveTextContent('Key: D6');

    fireEvent.click(screen.getByRole('button', { name: /Add Song/i }));
    expect(onOpenAddSong).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Tuner/i }));
    expect(onOpenTuner).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Delete saved song/i }));
    expect(onDeleteSong).toHaveBeenCalledTimes(1);
  });
});
