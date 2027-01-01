import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSongDocumentFromSargam } from '../../music';
import type { FluteProfile, ResolvedNote } from '../../music/types';
import { AccompanimentBar } from '../AccompanimentBar';
import { InstrumentStage } from '../InstrumentStage';
import { PasteSargamModal } from '../PasteSargamModal';

afterEach(() => {
  cleanup();
});

const SAMPLE_FLUTE: FluteProfile = {
  id: 'bansuri_g_base',
  name: 'G Base Bansuri (~25 in)',
  saMidi: 67,
  lengthInches: '~25 in',
};

const SAMPLE_NOTE: ResolvedNote = {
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

describe('PasteSargamModal (Personal Sargam Notes Editor)', () => {
  it('parses pasted notes live, supports quick-insert chips, saves a valid SongDocumentV2, and has zero AI/YouTube/Gemini UI', () => {
    const onSaveSong = vi.fn();
    const onClose = vi.fn();

    const { container } = render(
      <PasteSargamModal
        isOpen
        onClose={onClose}
        onSaveSong={onSaveSong}
        onImportJson={vi.fn()}
        notation="devanagari"
      />,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/gemini|youtube|spotify|api key/i);

    const saveBtn = screen.getByRole('button', { name: /Save to My Notes/i });
    expect(saveBtn).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText(/The Mountain, Resham Firiri/i), {
      target: { value: 'The Mountain' },
    });
    fireEvent.change(screen.getByPlaceholderText(/\[Main Hook\]/i), {
      target: { value: "ga pa sa' ga' pa' ni" },
    });

    // Quick-insert chip appends cleanly
    fireEvent.click(screen.getByRole('button', { name: 'D' }));

    const preview = screen.getByTestId('sargam-live-preview');
    expect(preview).toHaveTextContent('1 section · 7 notes');
    expect(saveBtn).not.toBeDisabled();

    fireEvent.click(saveBtn);
    expect(onSaveSong).toHaveBeenCalledTimes(1);
    const savedDoc = onSaveSong.mock.calls[0][0];
    expect(savedDoc.title).toBe('The Mountain');
    expect(savedDoc.category).toBe('my_notes');
    expect(savedDoc.sections[0].notes.map((n: { swaraKey: string }) => n.swaraKey)).toEqual([
      'G',
      'P',
      "S'",
      "G'",
      "P'",
      'N',
      'D',
    ]);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('pre-fills existing saved song in edit mode and preserves its id on update', () => {
    const existing = buildSongDocumentFromSargam({
      id: 'my-saved-1',
      title: 'Resham Custom',
      artist: 'Phone Notes',
      category: 'nepali',
      rawNotes: 'G G P D P G',
      tonicMidi: 67,
      detectedKey: 'G4 (G Major)',
      bpm: 100,
      taal: 'dadra',
    });

    const onSaveSong = vi.fn();
    render(
      <PasteSargamModal
        isOpen
        onClose={vi.fn()}
        onSaveSong={onSaveSong}
        editingSong={existing}
      />,
    );

    expect(screen.getByText('Edit Saved Sargam Notes')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Resham Custom')).toBeInTheDocument();
    expect(screen.getByDisplayValue('G G P D P G')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Update Saved Notes/i }));
    expect(onSaveSong).toHaveBeenCalledTimes(1);
    expect(onSaveSong.mock.calls[0][0].id).toBe('my-saved-1');
    expect(onSaveSong.mock.calls[0][0].category).toBe('nepali');
  });
});

describe('Sample loading indicators (v0.4.0)', () => {
  it('displays Loading studio samples… in InstrumentStage only while isLoadingSamples is true', () => {
    const { rerender } = render(
      <InstrumentStage
        instrument="bansuri"
        onInstrumentChange={vi.fn()}
        activeNote={SAMPLE_NOTE}
        notation="devanagari"
        tonicMidi={67}
        fluteProfile={SAMPLE_FLUTE}
        fingeringMode="hindustani_3_closed"
        recorderFingering={{ midi: 67, thumb: 1, holes: [1, 1, 1, 0, 0, 0, 0], octave: 'mid' }}
        guitarPosition={{ stringNumber: 1, stringName: 'e', fret: 3, midi: 67 }}
        isLoadingSamples
      />,
    );

    expect(screen.getByTestId('stage-loading-samples')).toHaveTextContent(
      'Loading studio samples…',
    );

    rerender(
      <InstrumentStage
        instrument="bansuri"
        onInstrumentChange={vi.fn()}
        activeNote={SAMPLE_NOTE}
        notation="devanagari"
        tonicMidi={67}
        fluteProfile={SAMPLE_FLUTE}
        fingeringMode="hindustani_3_closed"
        recorderFingering={{ midi: 67, thumb: 1, holes: [1, 1, 1, 0, 0, 0, 0], octave: 'mid' }}
        guitarPosition={{ stringNumber: 1, stringName: 'e', fret: 3, midi: 67 }}
        isLoadingSamples={false}
      />,
    );

    expect(screen.queryByTestId('stage-loading-samples')).not.toBeInTheDocument();
  });

  it('displays Acoustic Tanpura, Acoustic Tabla, and Loading sounds… pill in AccompanimentBar', () => {
    const { rerender } = render(
      <AccompanimentBar
        tanpuraEnabled={false}
        tanpuraTuning="pa_sa"
        tonicLabel="G4"
        tanpuraVolumeDb={-16}
        onToggleTanpura={vi.fn()}
        onTanpuraTuningChange={vi.fn()}
        onTanpuraVolumeChange={vi.fn()}
        taal="off"
        taalVolumeDb={-12}
        onTaalChange={vi.fn()}
        onTaalVolumeChange={vi.fn()}
        isLoadingSamples
      />,
    );

    expect(screen.getByRole('button', { name: /Acoustic Tanpura/i })).toBeInTheDocument();
    expect(screen.getByText('Acoustic Tabla')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4/4 Metronome' })).toBeInTheDocument();
    expect(screen.getByTestId('accompaniment-loading-pill')).toHaveTextContent('Loading sounds…');

    rerender(
      <AccompanimentBar
        tanpuraEnabled={false}
        tanpuraTuning="pa_sa"
        tonicLabel="G4"
        tanpuraVolumeDb={-16}
        onToggleTanpura={vi.fn()}
        onTanpuraTuningChange={vi.fn()}
        onTanpuraVolumeChange={vi.fn()}
        taal="off"
        taalVolumeDb={-12}
        onTaalChange={vi.fn()}
        onTaalVolumeChange={vi.fn()}
        isLoadingSamples={false}
      />,
    );

    expect(screen.queryByTestId('accompaniment-loading-pill')).not.toBeInTheDocument();
  });
});
