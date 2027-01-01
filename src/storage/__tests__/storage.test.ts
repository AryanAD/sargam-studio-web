import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLUTE_PROFILES, getBansuriFingering } from '../../music/bansuriFingering';
import { DEVANAGARI_LABELS, ENGLISH_LABELS, midiToFreq, midiToWestern, SWARA_SEMITONES } from '../../music/swaras';
import type {
  BansuriFingeringMode,
  FluteProfile,
  NotationMode,
  ResolvedNote,
  SongDocumentV2,
  SwaraKey,
} from '../../music/types';
import {
  buildSargamPdfBlob,
  deleteSong,
  exportSargamPdf,
  exportSongAsJson,
  getSavedCustomFlutes,
  importSongFromJsonFile,
  listSavedSongs,
  saveCustomFlute,
  saveSong,
} from '../index';
import type { PdfExportOptions } from '../types';

// Minimal valid 1x1 transparent PNG data URL for testing the Canvas-to-jsPDF pipeline in jsdom.
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function makeSampleSong(overrides: Partial<SongDocumentV2> = {}): SongDocumentV2 {
  const tonicMidi = 62;
  return {
    schemaVersion: 2,
    id: 'test-song-1',
    title: 'Raag Yaman Study #1!',
    artist: 'Sargam Studio',
    sourceType: 'custom',
    detectedKey: 'D major',
    tonicMidi,
    ragaHint: 'Yaman Kalyan',
    bpm: 84,
    taal: 'teentaal',
    difficulty: 'beginner',
    defaultFingeringMode: 'hindustani_3_closed',
    createdAt: '2026-06-01T10:00:00.000Z',
    sections: [
      {
        id: 'sec-1',
        label: '1. Sthayi',
        description: 'Opening phrase in Madhyam and Taar Saptak with half-hole komal notes.',
        tip: 'Keep breath steady when transitioning from M to P.',
        notes: [
          {
            id: 'n1',
            swaraKey: 'S',
            midi: 62,
            freq: 293.66,
            beats: 2,
            startBeat: 0,
            ornament: 'hold',
          },
          {
            id: 'n2',
            swaraKey: 'r',
            midi: 63,
            freq: 311.13,
            beats: 1,
            startBeat: 2,
          },
          {
            id: 'n3',
            swaraKey: 'M',
            midi: 68,
            freq: 415.3,
            beats: 1.5,
            startBeat: 3,
          },
          {
            id: 'n4',
            swaraKey: "S'",
            midi: 74,
            freq: 587.33,
            beats: 3.5,
            startBeat: 4.5,
          },
        ],
      },
    ],
    ...overrides,
  };
}

function buildResolvedSections(
  song: SongDocumentV2,
  fluteProfile: FluteProfile,
  fingeringMode: BansuriFingeringMode,
): PdfExportOptions['resolvedSections'] {
  return song.sections.map((section) => ({
    section,
    notes: section.notes.map((event): ResolvedNote => {
      const relSemitones = SWARA_SEMITONES[event.swaraKey];
      const playbackMidi = fluteProfile.saMidi + relSemitones;
      return {
        event,
        swaraKey: event.swaraKey,
        relSemitones,
        playbackMidi,
        playbackFreq: midiToFreq(playbackMidi),
        westernNote: midiToWestern(playbackMidi),
        devanagariLabel: DEVANAGARI_LABELS[event.swaraKey],
        englishLabel: ENGLISH_LABELS[event.swaraKey],
        bansuri: getBansuriFingering(event.swaraKey, fingeringMode),
      };
    }),
  }));
}

function createMockCanvas2dContext() {
  const fillTextCalls: string[] = [];
  const ctx = {
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
    scale: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 8 })),
    fillText: vi.fn((text: string) => {
      fillTextCalls.push(text);
    }),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, fillTextCalls };
}

async function readBlobPrefix(blob: Blob, bytes = 5): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    const buf = await blob.arrayBuffer();
    return new TextDecoder().decode(new Uint8Array(buf.slice(0, bytes)));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) {
        resolve(new TextDecoder().decode(new Uint8Array(result.slice(0, bytes))));
      } else {
        resolve(String(result ?? '').slice(0, bytes));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
}

function installMemoryLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

function mockObjectUrl() {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const createMock = vi.fn().mockReturnValue('blob:mock-object-url');
  const revokeMock = vi.fn();

  Object.defineProperty(URL, 'createObjectURL', {
    value: createMock,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: revokeMock,
    configurable: true,
    writable: true,
  });

  return {
    createMock,
    revokeMock,
    restore() {
      Object.defineProperty(URL, 'createObjectURL', {
        value: originalCreate,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        value: originalRevoke,
        configurable: true,
        writable: true,
      });
    },
  };
}

describe('songLibrary', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves, lists, updates, and deletes songs end-to-end', async () => {
    const songA = makeSampleSong({
      id: 'song-a',
      title: 'Older Song',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const songB = makeSampleSong({
      id: 'song-b',
      title: 'Newer Song',
      createdAt: '2026-05-01T00:00:00.000Z',
    });

    await saveSong(songA);
    await saveSong(songB);

    const listed = await listSavedSongs();
    expect(listed.map((s) => s.id)).toEqual(['song-b', 'song-a']);

    // Update existing song
    await saveSong({ ...songA, title: 'Updated Older Song' });
    const afterUpdate = await listSavedSongs();
    expect(afterUpdate).toHaveLength(2);
    expect(afterUpdate.find((s) => s.id === 'song-a')?.title).toBe('Updated Older Song');

    // Delete song
    await deleteSong('song-b');
    const afterDelete = await listSavedSongs();
    expect(afterDelete.map((s) => s.id)).toEqual(['song-a']);
  });

  it('rejects invalid song documents on saveSong', async () => {
    const invalid = { ...makeSampleSong(), bpm: 999 } as SongDocumentV2;
    await expect(saveSong(invalid)).rejects.toThrow(/Invalid SongDocumentV2/);
  });

  it('imports valid JSON files and rejects malformed or schema-invalid JSON', async () => {
    const song = makeSampleSong({ id: 'imported-1', title: 'Imported Melody' });
    const validFile = new File([JSON.stringify(song)], 'melody.json', {
      type: 'application/json',
    });
    const imported = await importSongFromJsonFile(validFile);
    expect(imported.id).toBe('imported-1');
    expect(imported.title).toBe('Imported Melody');

    const badJsonFile = new File(['{not valid json'], 'broken.json', {
      type: 'application/json',
    });
    await expect(importSongFromJsonFile(badJsonFile)).rejects.toThrow(/Invalid song JSON file/);

    const invalidSchemaFile = new File(
      [JSON.stringify({ schemaVersion: 1, id: 'old' })],
      'v1.json',
      { type: 'application/json' },
    );
    await expect(importSongFromJsonFile(invalidSchemaFile)).rejects.toThrow(
      /Invalid SongDocumentV2/,
    );
  });

  it('exports a song as a sanitized .json download', () => {
    const urlMocks = mockObjectUrl();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      const song = makeSampleSong({ title: 'My Bansuri / Study!' });
      exportSongAsJson(song);

      expect(urlMocks.createMock).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(urlMocks.revokeMock).not.toHaveBeenCalled(); // Deferred for mobile safety
    } finally {
      urlMocks.restore();
    }
  });

  it('persists and deduplicates custom flute profiles in localStorage', () => {
    const customA: FluteProfile = {
      id: 'custom-f-sharp',
      name: 'F# Base Bansuri',
      saMidi: 66,
      lengthInches: '~27 in',
    };
    const customADupeById: FluteProfile = {
      id: 'custom-f-sharp',
      name: 'F# Base Bansuri (Calibrated)',
      saMidi: 66,
      lengthInches: '~27 in',
    };
    const customADupeByScaleAndName: FluteProfile = {
      id: 'custom-f-sharp-2',
      name: 'F# Base Bansuri (Calibrated)',
      saMidi: 66,
      lengthInches: '~27 in',
    };
    const customB: FluteProfile = {
      id: 'custom-a-medium',
      name: 'A Medium Bansuri',
      saMidi: 69,
      lengthInches: '~22 in',
    };

    saveCustomFlute(customA);
    saveCustomFlute(customADupeById);
    saveCustomFlute(customADupeByScaleAndName);
    saveCustomFlute(customB);

    const saved = getSavedCustomFlutes();
    expect(saved).toHaveLength(2);
    expect(saved[0].id).toBe('custom-a-medium');
    expect(saved[0].isCustom).toBe(true);
    expect(saved[1].id).toBe('custom-f-sharp-2');
    expect(saved[1].isCustom).toBe(true);
  });
});

describe('pdfExporter', () => {
  const defaultFlute = FLUTE_PROFILES[5]; // G Base Bansuri (~25–26 in)

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makePdfOptions(
    notation: NotationMode = 'devanagari',
    fingeringMode: BansuriFingeringMode = 'hindustani_3_closed',
    songOverride?: SongDocumentV2,
  ): PdfExportOptions {
    const song = songOverride ?? makeSampleSong();
    return {
      song,
      bpm: song.bpm,
      fluteProfile: defaultFlute,
      fingeringMode,
      notation,
      resolvedSections: buildResolvedSections(song, defaultFlute, fingeringMode),
    };
  }

  it('builds a valid non-empty PDF blob with sanitized slug filename even without Canvas 2D', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    const { blob, filename } = await buildSargamPdfBlob(makePdfOptions('devanagari'));
    expect(filename).toBe('raag-yaman-study-1-sargam-chart.pdf');
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(500);

    const header = await readBlobPrefix(blob, 5);
    expect(header).toBe('%PDF-');
  });

  it('renders high-DPI Canvas pages, strips U+0307 Taar combining dot, avoids duplicating flute length, and paginates multi-page charts', async () => {
    const { ctx, fillTextCalls } = createMockCanvas2dContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(TINY_PNG_DATA_URL);

    // Create a multi-page song with 80 notes
    const swaras: SwaraKey[] = ['S', 'r', 'R', 'g', 'G', 'm', 'M', 'P', 'd', 'D', 'n', 'N', "S'"];
    const manyNotes = Array.from({ length: 80 }, (_, idx) => {
      const swaraKey = swaras[idx % swaras.length];
      const midi = 62 + SWARA_SEMITONES[swaraKey];
      return {
        id: `many-${idx}`,
        swaraKey,
        midi,
        freq: midiToFreq(midi),
        beats: idx % 3 === 0 ? 3.5 : 1,
        startBeat: idx,
      };
    });

    const longSong = makeSampleSong({
      title: 'Long Multi-Page Concert Piece',
      sections: [
        {
          id: 'long-1',
          label: '1. Extended Alap & Gat',
          description: 'Covers multiple pages to verify pagination and footer numbering.',
          tip: 'Watch half-holes on komal swaras.',
          notes: manyNotes,
        },
      ],
    });

    const { blob, filename } = await buildSargamPdfBlob(
      makePdfOptions('devanagari', 'hindustani_3_closed', longSong),
    );

    expect(filename).toBe('long-multi-page-concert-piece-sargam-chart.pdf');
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1000);

    // Verify U+0307 was stripped from rendered Devanagari Taar glyphs
    expect(fillTextCalls.some((t) => t.includes('\u0307'))).toBe(false);
    // Verify flute length is not duplicated in parentheses
    expect(
      fillTextCalls.some((t) => t.includes('(~25–26 in) (~25–26 in)')),
    ).toBe(false);
    // Verify multi-page footer numbering
    expect(fillTextCalls.some((t) => /^Page 1 of [2-9]$/.test(t))).toBe(true);
    expect(fillTextCalls.some((t) => /^Page 2 of [2-9]$/.test(t))).toBe(true);
    expect(fillTextCalls).toContain('sargam-studio-web');
  });

  it('uses navigator.share on mobile browsers when file sharing is supported', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);

    const originalUa = navigator.userAgent;
    const originalShare = navigator.share;
    const originalCanShare = navigator.canShare;

    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
      configurable: true,
    });
    Object.defineProperty(navigator, 'share', {
      value: shareMock,
      configurable: true,
    });
    Object.defineProperty(navigator, 'canShare', {
      value: canShareMock,
      configurable: true,
    });

    try {
      const result = await exportSargamPdf(makePdfOptions('english'));
      expect(result.method).toBe('share');
      expect(result.filename).toBe('raag-yaman-study-1-sargam-chart.pdf');
      expect(result.byteLength).toBeGreaterThan(500);
      expect(canShareMock).toHaveBeenCalledTimes(1);
      expect(shareMock).toHaveBeenCalledTimes(1);

      // AbortError (user cancels share sheet) should resolve cleanly without throwing
      const abortErr = new Error('Share cancelled');
      abortErr.name = 'AbortError';
      shareMock.mockRejectedValueOnce(abortErr);

      const cancelledResult = await exportSargamPdf(makePdfOptions('english'));
      expect(cancelledResult.method).toBe('share');
    } finally {
      Object.defineProperty(navigator, 'userAgent', { value: originalUa, configurable: true });
      Object.defineProperty(navigator, 'share', { value: originalShare, configurable: true });
      Object.defineProperty(navigator, 'canShare', {
        value: originalCanShare,
        configurable: true,
      });
    }
  });

  it('falls back cleanly to <a download> on desktop browsers', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const urlMocks = mockObjectUrl();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const originalUa = navigator.userAgent;
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0',
      configurable: true,
    });

    try {
      const result = await exportSargamPdf(makePdfOptions('western', 'beginner_6_closed'));
      expect(result.method).toBe('download');
      expect(result.filename).toBe('raag-yaman-study-1-sargam-chart.pdf');
      expect(result.byteLength).toBeGreaterThan(500);
      expect(urlMocks.createMock).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
    } finally {
      urlMocks.restore();
      Object.defineProperty(navigator, 'userAgent', { value: originalUa, configurable: true });
    }
  });
});
