import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  BansuriFingering,
  FluteProfile,
  GuitarPosition,
  RecorderFingering,
  ResolvedNote,
  SongSection,
} from '../../music/types';
import { BansuriDiagram } from '../BansuriDiagram';
import { InstrumentStage } from '../InstrumentStage';
import { NoteStrip } from '../NoteStrip';
import { SectionBar } from '../SectionBar';
import { SwaraText, formatFluteProfileLabel } from '../SwaraText';

afterEach(() => {
  cleanup();
});

const SAMPLE_FLUTE: FluteProfile = {
  id: 'bansuri_g_base',
  name: 'G Base',
  saMidi: 67,
  lengthInches: '~25–26 in',
};

const KOMAL_RE_FINGERING: BansuriFingering = {
  swaraKey: 'r',
  holes: [1, 1, 0.5, 0, 0, 0],
  breath: 'Steady',
  octave: 'madhya',
};

const SAMPLE_NOTES: ResolvedNote[] = [
  {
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
  },
  {
    event: {
      id: 'n2',
      swaraKey: 'r',
      midi: 68,
      freq: 415.3,
      beats: 2.5,
      startBeat: 1,
      glideFrom: 'S',
      ornament: 'meend',
    },
    swaraKey: 'r',
    relSemitones: 1,
    playbackMidi: 68,
    playbackFreq: 415.3,
    westernNote: 'G#4',
    devanagariLabel: 'रे॒',
    englishLabel: 'r',
    bansuri: KOMAL_RE_FINGERING,
  },
];

const SAMPLE_SECTIONS: SongSection[] = [
  {
    id: 'p0',
    label: '0. 0:00 Alap',
    description: 'Slow floating opening.',
    tip: 'Keep breath soft on Mandra notes.',
    notes: SAMPLE_NOTES.map((n) => n.event),
  },
  {
    id: 'p1',
    label: '1. Before Tabla',
    description: 'Rising motif into the rhythm.',
    notes: SAMPLE_NOTES.map((n) => n.event),
  },
];

const SAMPLE_RECORDER: RecorderFingering = {
  midi: 72,
  thumb: 0.5,
  holes: [1, 1, 1, 0, 0, 0, 0],
  octave: 'mid',
};

const SAMPLE_GUITAR: GuitarPosition = {
  stringNumber: 3,
  stringName: 'G',
  fret: 2,
  midi: 57,
};

describe('BansuriDiagram', () => {
  it('renders closed (1), half-hole (0.5 semicircle path), and open (0) holes distinctly', () => {
    const { container } = render(
      <BansuriDiagram
        swaraLabel="रे॒"
        westernNote="G#4"
        playbackFreq={415.3}
        fingering={KOMAL_RE_FINGERING}
        fluteProfile={SAMPLE_FLUTE}
        fingeringMode="hindustani_3_closed"
        isDevanagari
      />,
    );

    const closedHoles = container.querySelectorAll('[data-hole-state="closed"]');
    const halfHoles = container.querySelectorAll('[data-hole-state="half"]');
    const openHoles = container.querySelectorAll('[data-hole-state="open"]');

    expect(closedHoles).toHaveLength(2);
    expect(halfHoles).toHaveLength(1);
    expect(openHoles).toHaveLength(3);

    // Closed hole uses solid var(--on-surface) fill
    const l1Circle = closedHoles[0]?.querySelector('circle');
    expect(l1Circle).toHaveAttribute('fill', 'var(--on-surface)');

    // Open hole uses hollow var(--bg-elevated) fill
    const r1Circle = openHoles[0]?.querySelector('circle');
    expect(r1Circle).toHaveAttribute('fill', 'var(--bg-elevated)');

    // Half hole renders both circle outline AND explicit left semicircle <path>
    const l3Semicircle = screen.getByTestId('half-hole-semicircle-L3');
    expect(l3Semicircle.tagName.toLowerCase()).toBe('path');
    expect(l3Semicircle).toHaveAttribute('fill', 'var(--on-surface)');
    expect(l3Semicircle.getAttribute('d')).toContain('A ');

    // Legend and breath badge present
    expect(screen.getByText(/Half-hole \(15–25% vent\)/i)).toBeInTheDocument();
    expect(screen.getByTestId('bansuri-breath')).toHaveTextContent('Steady breath');
  });
});

describe('NoteStrip', () => {
  it('renders formatted notes and triggers onSelectNote on click', () => {
    const onSelectNote = vi.fn();
    render(
      <NoteStrip
        notes={SAMPLE_NOTES}
        activeIndex={0}
        notation="devanagari"
        onSelectNote={onSelectNote}
      />,
    );

    const chips = screen.getAllByRole('listitem');
    expect(chips).toHaveLength(2);
    expect(chips[0]).toHaveTextContent('सा');
    expect(chips[0]).toHaveTextContent('1b');
    expect(chips[0]).toHaveAttribute('aria-pressed', 'true');

    expect(chips[1]).toHaveTextContent('रे॒');
    expect(chips[1]).toHaveTextContent('2.5b');
    expect(chips[1]).toHaveClass('is-hold');

    fireEvent.click(chips[1]);
    expect(onSelectNote).toHaveBeenCalledTimes(1);
    expect(onSelectNote).toHaveBeenCalledWith(1);
  });
});

describe('SectionBar', () => {
  it('sets aria-pressed accurately and notifies on section click', () => {
    const onSelectSection = vi.fn();
    render(
      <SectionBar
        sections={SAMPLE_SECTIONS}
        activeSectionId="p0"
        onSelectSection={onSelectSection}
      />,
    );

    const btn0 = screen.getByRole('button', { name: '0. 0:00 Alap' });
    const btn1 = screen.getByRole('button', { name: '1. Before Tabla' });

    expect(btn0).toHaveAttribute('aria-pressed', 'true');
    expect(btn1).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Slow floating opening.')).toBeInTheDocument();
    expect(screen.getByText('Keep breath soft on Mandra notes.')).toBeInTheDocument();

    fireEvent.click(btn1);
    expect(onSelectSection).toHaveBeenCalledWith('p1');
  });
});

describe('InstrumentStage', () => {
  it('switches cleanly across bansuri, piano, recorder, and guitar', () => {
    const onInstrumentChange = vi.fn();
    const baseProps = {
      onInstrumentChange,
      activeNote: SAMPLE_NOTES[1],
      notation: 'devanagari' as const,
      tonicMidi: 67,
      fluteProfile: SAMPLE_FLUTE,
      fingeringMode: 'hindustani_3_closed' as const,
      recorderFingering: SAMPLE_RECORDER,
      guitarPosition: SAMPLE_GUITAR,
    };

    const { rerender } = render(<InstrumentStage {...baseProps} instrument="bansuri" />);
    expect(screen.getByTestId('bansuri-diagram')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Piano' }));
    expect(onInstrumentChange).toHaveBeenCalledWith('piano');

    rerender(<InstrumentStage {...baseProps} instrument="piano" />);
    expect(screen.getByTestId('piano-diagram')).toBeInTheDocument();

    rerender(<InstrumentStage {...baseProps} instrument="recorder" />);
    expect(screen.getByTestId('recorder-diagram')).toBeInTheDocument();

    rerender(<InstrumentStage {...baseProps} instrument="guitar" />);
    expect(screen.getByTestId('guitar-diagram')).toBeInTheDocument();
    expect(screen.getByTestId('guitar-tab-readout')).toHaveTextContent('String 3 (G) · Fret 2');
  });
});

describe('SwaraText & formatFluteProfileLabel', () => {
  it('strips U+0307 Taar combining dot to prevent Devanagari tofu and marks data-taar', () => {
    render(<SwaraText label={'सा\u0307'} isDevanagari testId="taar-sa" />);
    const el = screen.getByTestId('taar-sa');
    expect(el).toHaveAttribute('data-taar', 'true');
    expect(el).toHaveClass('swara-taar', 'devanagari');
    expect(el.textContent).toBe('सा');
    expect(el.textContent).not.toContain('\u0307');
  });

  it('does not duplicate lengthInches when profile name already includes it', () => {
    expect(
      formatFluteProfileLabel({
        id: 'bansuri_g_base',
        name: 'G Base Bansuri (~25–26 in)',
        saMidi: 67,
        lengthInches: '~25–26 in',
      }),
    ).toBe('G Base Bansuri (~25–26 in)');

    expect(formatFluteProfileLabel(SAMPLE_FLUTE)).toBe('G Base (~25–26 in)');
  });
});
