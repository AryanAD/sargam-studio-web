import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedNote } from '../../music/types';

interface ScheduledEvent {
  id: number;
  time: string | number;
  callback: (time: number) => void;
}

interface RepeatEvent {
  id: number;
  interval: string | number;
  callback: (time: number) => void;
}

interface SamplerRecord {
  baseUrl: string;
  urls: Record<string, string>;
  onload?: () => void;
  onerror?: (err?: unknown) => void;
  loaded: boolean;
  triggerCalls: Array<{ freq: number; duration: number; time?: number }>;
  releaseAllCount: number;
}

interface PlayersRecord {
  urls: Record<string, string>;
  onload?: () => void;
  onerror?: (err?: unknown) => void;
  loaded: boolean;
  startedKeys: string[];
}

interface PlayerRecord {
  url: string;
  playbackRate: number;
  onload?: () => void;
  onerror?: (err?: unknown) => void;
  loaded: boolean;
  startCalls: number;
  stopCalls: number;
}

const mockState = vi.hoisted(() => {
  let nextEventId = 1;
  let scheduledEvents: ScheduledEvent[] = [];
  let repeatEvents: RepeatEvent[] = [];
  const drawCallbacks: Array<{ callback: () => void; time: number }> = [];
  const triggerAttackReleaseCalls: Array<{
    freq: number;
    duration: number;
    time?: number;
  }> = [];
  const triggerReleaseCalls: number[] = [];

  const samplers: SamplerRecord[] = [];
  const playersInstances: PlayersRecord[] = [];
  const playerInstances: PlayerRecord[] = [];

  let autoLoadSamples = true;
  let membraneInstantiations = 0;

  const voiceCalls = {
    mono: [] as Array<{ freq: number; duration: number; time?: number }>,
    poly: [] as Array<{ freq: number; duration: number; time?: number }>,
    synth: [] as Array<{ freq: number; duration: number; time?: number }>,
    noiseSynth: [] as Array<{ duration: string | number }>,
    polyReleaseAll: 0,
    synthRelease: 0,
  };

  const clockCallbacks: Array<(time: number) => void> = [];
  const clockStartCalls = { count: 0 };
  const clockStopCalls = { count: 0 };

  const bpmObj = {
    value: 120,
    rampTo: vi.fn((target: number) => {
      bpmObj.value = target;
    }),
  };

  const transport = {
    PPQ: 192,
    position: 0,
    bpm: bpmObj,
    schedule: vi.fn((callback: (time: number) => void, time: string | number) => {
      const id = nextEventId++;
      scheduledEvents.push({ id, time, callback });
      return id;
    }),
    scheduleRepeat: vi.fn(
      (callback: (time: number) => void, interval: string | number) => {
        const id = nextEventId++;
        repeatEvents.push({ id, interval, callback });
        return id;
      },
    ),
    clear: vi.fn((id: number) => {
      scheduledEvents = scheduledEvents.filter((evt) => evt.id !== id);
      repeatEvents = repeatEvents.filter((evt) => evt.id !== id);
    }),
    cancel: vi.fn(() => {
      scheduledEvents = [];
      repeatEvents = [];
    }),
    start: vi.fn(),
    stop: vi.fn(),
  };

  const draw = {
    schedule: vi.fn((callback: () => void, time: number) => {
      drawCallbacks.push({ callback, time });
      callback();
    }),
  };

  const startFn = vi.fn(async (): Promise<void> => {});
  const nowFn = vi.fn(() => 1.0);

  return {
    transport,
    draw,
    startFn,
    nowFn,
    getScheduledEvents: () => scheduledEvents,
    getRepeatEvents: () => repeatEvents,
    drawCallbacks,
    triggerAttackReleaseCalls,
    triggerReleaseCalls,
    samplers,
    playersInstances,
    playerInstances,
    getAutoLoadSamples: () => autoLoadSamples,
    setAutoLoadSamples: (val: boolean) => {
      autoLoadSamples = val;
    },
    getMembraneInstantiations: () => membraneInstantiations,
    incrementMembraneInstantiations: () => {
      membraneInstantiations += 1;
    },
    voiceCalls,
    clockCallbacks,
    clockStartCalls,
    clockStopCalls,
    reset() {
      nextEventId = 1;
      scheduledEvents = [];
      repeatEvents = [];
      drawCallbacks.length = 0;
      triggerAttackReleaseCalls.length = 0;
      triggerReleaseCalls.length = 0;
      samplers.length = 0;
      playersInstances.length = 0;
      playerInstances.length = 0;
      autoLoadSamples = true;
      membraneInstantiations = 0;
      voiceCalls.mono.length = 0;
      voiceCalls.poly.length = 0;
      voiceCalls.synth.length = 0;
      voiceCalls.noiseSynth.length = 0;
      voiceCalls.polyReleaseAll = 0;
      voiceCalls.synthRelease = 0;
      clockCallbacks.length = 0;
      clockStartCalls.count = 0;
      clockStopCalls.count = 0;
      bpmObj.value = 120;
      bpmObj.rampTo.mockClear();
      transport.schedule.mockClear();
      transport.scheduleRepeat.mockClear();
      transport.clear.mockClear();
      transport.cancel.mockClear();
      transport.start.mockClear();
      transport.stop.mockClear();
      draw.schedule.mockClear();
      startFn.mockClear();
      nowFn.mockClear();
    },
  };
});

vi.mock('tone', () => {
  class MockNode {
    connect = vi.fn(() => this);
    toDestination = vi.fn(() => this);
    dispose = vi.fn();
  }

  class MockSampler extends MockNode {
    private readonly record: SamplerRecord;
    loaded: boolean;

    constructor(options: {
      urls?: Record<string, string>;
      baseUrl?: string;
      onload?: () => void;
      onerror?: (err?: unknown) => void;
    }) {
      super();
      this.loaded = mockState.getAutoLoadSamples();
      this.record = {
        baseUrl: options?.baseUrl ?? '',
        urls: options?.urls ?? {},
        onload: options?.onload,
        onerror: options?.onerror,
        loaded: this.loaded,
        triggerCalls: [],
        releaseAllCount: 0,
      };
      mockState.samplers.push(this.record);
      if (this.loaded && typeof options?.onload === 'function') {
        options.onload();
      }
    }

    triggerAttackRelease = vi.fn(
      (freq: number, duration: number, time?: number) => {
        this.record.triggerCalls.push({ freq, duration, time });
        mockState.triggerAttackReleaseCalls.push({ freq, duration, time });
      },
    );

    releaseAll = vi.fn((time?: number) => {
      this.record.releaseAllCount += 1;
      mockState.triggerReleaseCalls.push(time ?? 0);
    });
  }

  class MockPlayers extends MockNode {
    private readonly record: PlayersRecord;
    private readonly keyPlayers = new Map<
      string,
      { volume: { value: number }; start: ReturnType<typeof vi.fn> }
    >();
    loaded: boolean;

    constructor(options: {
      urls?: Record<string, string>;
      onload?: () => void;
      onerror?: (err?: unknown) => void;
    }) {
      super();
      this.loaded = mockState.getAutoLoadSamples();
      const urls = options?.urls ?? {};
      this.record = {
        urls,
        onload: options?.onload,
        onerror: options?.onerror,
        loaded: this.loaded,
        startedKeys: [],
      };
      for (const key of Object.keys(urls)) {
        this.keyPlayers.set(key, {
          volume: { value: 0 },
          start: vi.fn(() => {
            this.record.startedKeys.push(key);
          }),
        });
      }
      mockState.playersInstances.push(this.record);
      if (this.loaded && typeof options?.onload === 'function') {
        options.onload();
      }
    }

    has = vi.fn((key: string) => this.keyPlayers.has(key));

    player = vi.fn((key: string) => {
      const p = this.keyPlayers.get(key);
      if (!p) throw new Error(`Missing player ${key}`);
      return p;
    });
  }

  class MockPlayer extends MockNode {
    private readonly record: PlayerRecord;
    loaded: boolean;
    buffer = { duration: 7.88 };

    constructor(options: {
      url?: string;
      onload?: () => void;
      onerror?: (err?: unknown) => void;
    }) {
      super();
      this.loaded = mockState.getAutoLoadSamples();
      this.record = {
        url: options?.url ?? '',
        playbackRate: 1,
        onload: options?.onload,
        onerror: options?.onerror,
        loaded: this.loaded,
        startCalls: 0,
        stopCalls: 0,
      };
      mockState.playerInstances.push(this.record);
      if (this.loaded && typeof options?.onload === 'function') {
        options.onload();
      }
    }

    get playbackRate(): number {
      return this.record.playbackRate;
    }

    set playbackRate(val: number) {
      this.record.playbackRate = val;
    }

    start = vi.fn(() => {
      this.record.startCalls += 1;
      return this;
    });

    stop = vi.fn(() => {
      this.record.stopCalls += 1;
      return this;
    });
  }

  class MockMonoSynth extends MockNode {
    detune = {};
    frequency = {
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    };
    triggerAttackRelease = vi.fn(
      (freq: number, duration: number, time?: number) => {
        mockState.triggerAttackReleaseCalls.push({ freq, duration, time });
        mockState.voiceCalls.mono.push({ freq, duration, time });
      },
    );
    triggerRelease = vi.fn((time: number) => {
      mockState.triggerReleaseCalls.push(time);
    });
  }

  class MockSynth extends MockNode {
    triggerAttackRelease = vi.fn(
      (freq: number, duration: number, time?: number) => {
        mockState.voiceCalls.synth.push({ freq, duration, time });
      },
    );
    triggerRelease = vi.fn(() => {
      mockState.voiceCalls.synthRelease += 1;
    });
  }

  class MockPolySynth extends MockNode {
    triggerAttackRelease = vi.fn(
      (freq: number, duration: number, time?: number) => {
        mockState.voiceCalls.poly.push({ freq, duration, time });
      },
    );
    releaseAll = vi.fn(() => {
      mockState.voiceCalls.polyReleaseAll += 1;
    });
  }

  class MockMembraneSynth extends MockNode {
    constructor() {
      super();
      mockState.incrementMembraneInstantiations();
    }
    triggerAttackRelease = vi.fn();
  }

  class MockNoiseSynth extends MockNode {
    triggerAttackRelease = vi.fn((duration: string | number) => {
      mockState.voiceCalls.noiseSynth.push({ duration });
    });
  }

  class MockClock extends MockNode {
    frequency = { value: 1 };
    constructor(callback: (time: number) => void, frequency?: number) {
      super();
      if (typeof frequency === 'number') {
        this.frequency.value = frequency;
      }
      mockState.clockCallbacks.push(callback);
    }
    start = vi.fn(() => {
      mockState.clockStartCalls.count += 1;
      return this;
    });
    stop = vi.fn(() => {
      mockState.clockStopCalls.count += 1;
      return this;
    });
  }

  class MockLFO extends MockNode {
    start = vi.fn(() => this);
    stop = vi.fn(() => this);
  }

  class MockNoise extends MockNode {
    start = vi.fn(() => this);
    stop = vi.fn(() => this);
  }

  class MockFilter extends MockNode {
    frequency = {
      value: 1000,
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    };
    gain = { value: 0 };
  }

  class MockAmplitudeEnvelope extends MockNode {
    triggerAttackRelease = vi.fn();
    triggerRelease = vi.fn();
  }

  class MockVolume extends MockNode {
    volume = {
      value: 0,
      rampTo: vi.fn((val: number) => {
        this.volume.value = val;
      }),
    };
  }

  class MockGain extends MockNode {
    gain = {
      value: 1,
      cancelScheduledValues: vi.fn(),
      setValueAtTime: vi.fn((val: number) => {
        this.gain.value = val;
      }),
      linearRampToValueAtTime: vi.fn((val: number) => {
        this.gain.value = val;
      }),
    };
  }

  class MockReverb extends MockNode {}
  class MockLimiter extends MockNode {}

  return {
    start: mockState.startFn,
    now: mockState.nowFn,
    getTransport: () => mockState.transport,
    getDraw: () => mockState.draw,
    Sampler: MockSampler,
    Players: MockPlayers,
    Player: MockPlayer,
    MonoSynth: MockMonoSynth,
    Synth: MockSynth,
    PolySynth: MockPolySynth,
    MembraneSynth: MockMembraneSynth,
    NoiseSynth: MockNoiseSynth,
    Clock: MockClock,
    LFO: MockLFO,
    Noise: MockNoise,
    Filter: MockFilter,
    AmplitudeEnvelope: MockAmplitudeEnvelope,
    Volume: MockVolume,
    Gain: MockGain,
    Reverb: MockReverb,
    Limiter: MockLimiter,
  };
});

import { BansuriSynth } from '../bansuriSynth';
import {
  GuitarSynth,
  NYLON_GUITAR_BASE_URL,
  PianoSynth,
  RECORDER_BASE_URL,
  RecorderSynth,
  SALAMANDER_PIANO_BASE_URL,
} from '../instrumentSynths';
import { TaalEngine } from '../taalEngine';
import {
  computeTanpuraPlaybackRate,
  foldTanpuraTonicFreq,
  getTanpuraStringFrequencies,
  TANPURA_BASE_SA_HZ,
  TanpuraEngine,
} from '../tanpuraEngine';
import { createBansuriPlayer } from '../transportPlayer';

function makeResolvedNote(
  id: string,
  swaraKey: ResolvedNote['swaraKey'],
  playbackFreq: number,
  startBeat: number,
  beats: number,
): ResolvedNote {
  return {
    event: {
      id,
      swaraKey,
      midi: 69,
      freq: playbackFreq,
      beats,
      startBeat,
    },
    swaraKey,
    relSemitones: 0,
    playbackMidi: 69,
    playbackFreq,
    westernNote: 'A4',
    devanagariLabel: 'सा',
    englishLabel: 'Sa',
    bansuri: {
      swaraKey,
      holes: [1, 1, 1, 0, 0, 0],
      breath: 'Steady',
      octave: 'madhya',
    },
  };
}

describe('createBansuriPlayer', () => {
  beforeEach(() => {
    mockState.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses Tone.getTransport() and Tone.getDraw() with zero setTimeout/setInterval note scheduling', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');

    const player = createBansuriPlayer();
    const notes = [
      makeResolvedNote('n1', 'S', 392.0, 0, 1),
      makeResolvedNote('n2', 'R', 440.0, 1, 1.5),
    ];

    const onNoteStart = vi.fn();
    const onStateChange = vi.fn();
    const onComplete = vi.fn();

    await player.playSection(notes, 100, {
      onNoteStart,
      onStateChange,
      onComplete,
    });

    expect(setTimeoutSpy).not.toHaveBeenCalled();
    expect(setIntervalSpy).not.toHaveBeenCalled();
    expect(mockState.startFn).toHaveBeenCalledTimes(1);
    expect(mockState.transport.start).toHaveBeenCalledTimes(1);
    expect(onStateChange).toHaveBeenCalledWith('playing');

    // 2 notes + 1 completion callback scheduled on Transport
    const events = mockState.getScheduledEvents();
    expect(events).toHaveLength(3);
    expect(events[0].time).toBe('0i');
    expect(events[1].time).toBe('192i');

    // Fire the scheduled callbacks in order
    events[0].callback(1.0);
    events[1].callback(1.6);
    events[2].callback(2.5);

    expect(mockState.draw.schedule).toHaveBeenCalledTimes(3);
    expect(onNoteStart).toHaveBeenNthCalledWith(1, notes[0], 0);
    expect(onNoteStart).toHaveBeenNthCalledWith(2, notes[1], 1);
    expect(onStateChange).toHaveBeenLastCalledWith('idle');
    expect(onComplete).toHaveBeenCalledTimes(1);

    player.dispose();
  });

  it('stop() cancels previous events cleanly before starting a new section', async () => {
    const player = createBansuriPlayer();
    const sectionA = [
      makeResolvedNote('a1', 'S', 392.0, 0, 1),
      makeResolvedNote('a2', 'G', 493.88, 1, 1),
    ];
    const sectionB = [makeResolvedNote('b1', 'P', 587.33, 0, 2)];

    const onNoteA = vi.fn();
    const onStateA = vi.fn();
    const onNoteB = vi.fn();

    await player.playSection(sectionA, 96, {
      onNoteStart: onNoteA,
      onStateChange: onStateA,
    });
    const staleEventsA = [...mockState.getScheduledEvents()];
    expect(staleEventsA).toHaveLength(3);

    player.stop();
    expect(mockState.transport.cancel).toHaveBeenCalled();
    expect(mockState.transport.stop).toHaveBeenCalled();
    expect(onStateA).toHaveBeenLastCalledWith('idle');
    expect(mockState.getScheduledEvents()).toHaveLength(0);

    // Even if a stale callback fires, generation guard ignores it
    staleEventsA[0].callback(1.2);
    expect(onNoteA).not.toHaveBeenCalled();

    // Start section B
    await player.playSection(sectionB, 110, { onNoteStart: onNoteB });
    const eventsB = mockState.getScheduledEvents();
    expect(eventsB).toHaveLength(2); // 1 note + 1 completion
    eventsB[0].callback(2.0);
    expect(onNoteB).toHaveBeenCalledWith(sectionB[0], 0);

    player.dispose();
  });

  it('setBpm() clamps to [30, 260] and updates transport BPM without altering scheduled frequencies', async () => {
    const player = createBansuriPlayer();
    const notes = [
      makeResolvedNote('n1', 'S', 440.0, 0, 1),
      makeResolvedNote('n2', 'P', 659.25, 1, 1),
    ];

    await player.playSection(notes, 100);
    const events = [...mockState.getScheduledEvents()];

    // Change BPM mid-section
    player.setBpm(150);
    expect(mockState.transport.bpm.rampTo).toHaveBeenCalledWith(150, 0.08);
    expect(mockState.transport.bpm.value).toBe(150);

    // Clamp bounds
    player.setBpm(10);
    expect(mockState.transport.bpm.value).toBe(30);
    player.setBpm(400);
    expect(mockState.transport.bpm.value).toBe(260);

    // Set to 120 BPM and trigger scheduled notes; frequencies must remain exact
    player.setBpm(120);
    events[0].callback(1.0);
    events[1].callback(1.5);

    const triggeredFreqs = mockState.triggerAttackReleaseCalls.map((c) => c.freq);
    expect(triggeredFreqs).toContain(440.0);
    expect(triggeredFreqs).toContain(659.25);

    player.dispose();
  });

  it('playSingleNote() stops active playback and passes exact freq', async () => {
    const player = createBansuriPlayer();
    const section = [makeResolvedNote('n1', 'S', 392.0, 0, 2)];
    const onStateChange = vi.fn();

    await player.playSection(section, 96, { onStateChange });
    mockState.triggerAttackReleaseCalls.length = 0;

    await player.playSingleNote(523.25, 0.75);

    expect(onStateChange).toHaveBeenLastCalledWith('idle');
    expect(mockState.transport.stop).toHaveBeenCalled();
    expect(mockState.transport.cancel).toHaveBeenCalled();

    expect(mockState.triggerAttackReleaseCalls[0]?.freq).toBe(523.25);
    expect(mockState.triggerAttackReleaseCalls[0]?.duration).toBe(0.75);

    player.dispose();
  });

  it('stop() during pending Tone.start() prevents stale section and single-note playback', async () => {
    let resolveSectionStart!: () => void;
    mockState.startFn.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSectionStart = resolve;
        }),
    );

    const player = createBansuriPlayer();
    const notes = [makeResolvedNote('n1', 'S', 392.0, 0, 1)];
    const onStateChange = vi.fn();
    const onNoteStart = vi.fn();

    const sectionPromise = player.playSection(notes, 96, {
      onStateChange,
      onNoteStart,
    });
    // Stop while Tone.start() is still pending
    player.stop();
    resolveSectionStart();
    await sectionPromise;

    expect(mockState.transport.start).not.toHaveBeenCalled();
    expect(mockState.getScheduledEvents()).toHaveLength(0);
    expect(onStateChange).not.toHaveBeenCalledWith('playing');
    expect(onNoteStart).not.toHaveBeenCalled();

    // Verify same guard for playSingleNote()
    let resolveSingleStart!: () => void;
    mockState.startFn.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSingleStart = resolve;
        }),
    );

    const singlePromise = player.playSingleNote(440.0, 0.5);
    player.stop();
    resolveSingleStart();
    await singlePromise;

    expect(mockState.triggerAttackReleaseCalls).toHaveLength(0);

    player.dispose();
  });

  it('instantiates Tone.Sampler with verified HTTPS CDN base URLs for Piano, Guitar, Recorder, and Bansuri', () => {
    const piano = new PianoSynth();
    const guitar = new GuitarSynth();
    const recorder = new RecorderSynth();
    const bansuri = new BansuriSynth();

    expect(mockState.samplers).toHaveLength(4);
    expect(mockState.samplers[0]?.baseUrl).toBe(SALAMANDER_PIANO_BASE_URL);
    expect(mockState.samplers[1]?.baseUrl).toBe(NYLON_GUITAR_BASE_URL);
    expect(mockState.samplers[2]?.baseUrl).toBe(RECORDER_BASE_URL);
    expect(mockState.samplers[3]?.baseUrl).toBe(
      'https://gleitz.github.io/midi-js-soundfonts/MusyngKite/flute-mp3/',
    );

    expect(piano.isLoaded()).toBe(true);
    expect(guitar.isLoaded()).toBe(true);
    expect(recorder.isLoaded()).toBe(true);
    expect(bansuri.isLoaded()).toBe(true);

    piano.dispose();
    guitar.dispose();
    recorder.dispose();
    bansuri.dispose();
  });

  it('switches instruments (piano, recorder, guitar, bansuri), triggers their Samplers, and releases prior audio', async () => {
    const player = createBansuriPlayer();
    expect(player.getInstrument()).toBe('bansuri');

    // Play bansuri -> Concert Flute Sampler
    await player.playSingleNote(440, 0.5);
    const bansuriSampler = mockState.samplers.find((s) =>
      s.baseUrl.includes('flute-mp3'),
    );
    expect(bansuriSampler?.triggerCalls[0]?.freq).toBe(440);

    // Switch to piano -> releases bansuri, plays Salamander Piano Sampler
    player.setInstrument('piano');
    expect(player.getInstrument()).toBe('piano');
    expect(bansuriSampler?.releaseAllCount).toBeGreaterThan(0);

    await player.playSingleNote(523.25, 0.6);
    const pianoSampler = mockState.samplers.find((s) =>
      s.baseUrl.includes('salamander'),
    );
    expect(pianoSampler?.triggerCalls[0]?.freq).toBe(523.25);

    // Switch to recorder -> releases piano, plays Recorder Sampler
    player.setInstrument('recorder');
    expect(player.getInstrument()).toBe('recorder');
    expect(pianoSampler?.releaseAllCount).toBeGreaterThan(0);

    await player.playSingleNote(587.33, 0.5);
    const recorderSampler = mockState.samplers.find((s) =>
      s.baseUrl.includes('recorder-mp3'),
    );
    expect(recorderSampler?.triggerCalls[0]?.freq).toBe(587.33);

    // Switch to guitar -> releases recorder, plays Nylon Guitar Sampler
    player.setInstrument('guitar');
    expect(player.getInstrument()).toBe('guitar');
    expect(recorderSampler?.releaseAllCount).toBeGreaterThan(0);

    await player.playSingleNote(329.63, 0.7);
    const guitarSampler = mockState.samplers.find((s) =>
      s.baseUrl.includes('acoustic_guitar_nylon-mp3'),
    );
    expect(guitarSampler?.triggerCalls[0]?.freq).toBe(329.63);

    // Switch back to bansuri -> releases guitar
    player.setInstrument('bansuri');
    expect(player.getInstrument()).toBe('bansuri');
    expect(guitarSampler?.releaseAllCount).toBeGreaterThan(0);

    player.dispose();
  });

  it('falls back cleanly with zero unhandled errors when CDN samples fail to load', () => {
    mockState.setAutoLoadSamples(false);

    const onLoadingChange = vi.fn();
    const piano = new PianoSynth({ onLoadingChange });
    const bansuri = new BansuriSynth();

    expect(piano.isLoaded()).toBe(false);
    expect(onLoadingChange).toHaveBeenCalledWith(true);

    // Simulate CDN failure
    mockState.samplers[0]?.onerror?.(new Error('Network blocked'));
    expect(piano.isLoaded()).toBe(false);
    expect(onLoadingChange).toHaveBeenLastCalledWith(false);

    // Triggering notes uses clean fallback voices without throwing
    piano.triggerNote(440, 0.5, 1.0);
    expect(mockState.voiceCalls.poly.length).toBeGreaterThan(0);

    bansuri.triggerNote(523.25, 0.5, 1.0);
    expect(mockState.voiceCalls.mono.length).toBeGreaterThan(0);

    piano.dispose();
    bansuri.dispose();
  });

  it('TaalEngine loads real acoustic audio/tabla/*.mp3 via Tone.Players and never instantiates MembraneSynth', async () => {
    const player = createBansuriPlayer();
    player.setTaal({ taal: 'keherwa', volumeDb: -10 });

    expect(mockState.getMembraneInstantiations()).toBe(0);
    expect(mockState.playersInstances).toHaveLength(1);

    const tablaUrls = mockState.playersInstances[0]?.urls ?? {};
    for (const bol of ['dha', 'dhin', 'ge', 'ke', 'na', 'ta', 'ti', 'tin', 'tun']) {
      expect(tablaUrls[bol]).toContain(`audio/tabla/${bol}.mp3`);
    }

    const notes = [makeResolvedNote('n1', 'S', 440, 0, 1)];
    const onNoteStart = vi.fn();
    await player.playSection(notes, 100, { onNoteStart });

    const repeats = mockState.getRepeatEvents();
    expect(repeats).toHaveLength(1);

    // Keherwa beats 1..4: dha, ge, na, ti
    repeats[0].callback(1.0);
    repeats[0].callback(1.6);
    repeats[0].callback(2.2);
    repeats[0].callback(2.8);

    expect(mockState.playersInstances[0]?.startedKeys).toEqual([
      'dha',
      'ge',
      'na',
      'ti',
    ]);
    expect(mockState.getMembraneInstantiations()).toBe(0);

    // Switch to metronome -> clean wooden click (sine ping + bandpass impulse), still zero MembraneSynth
    player.setTaal({ taal: 'metronome', volumeDb: -10 });
    const metroRepeats = mockState.getRepeatEvents();
    metroRepeats[0].callback(3.4);
    expect(mockState.voiceCalls.synth.some((c) => c.freq === 1050)).toBe(true);
    expect(mockState.voiceCalls.noiseSynth.length).toBeGreaterThan(0);
    expect(mockState.getMembraneInstantiations()).toBe(0);

    // Section note still plays normally
    const scheduled = mockState.getScheduledEvents();
    scheduled[0].callback(1.0);
    expect(onNoteStart).toHaveBeenCalledWith(notes[0], 0);

    // Disable Taal cleanly
    player.setTaal({ taal: 'off', volumeDb: -10 });
    expect(mockState.getRepeatEvents()).toHaveLength(0);

    player.dispose();
  });

  it('TanpuraEngine uses dual Tone.Player on audio/tanpura/tanpura_g.mp3 and folds playbackRate within [0.707, 1.414]', () => {
    // Verify octave folding & playbackRate bounds across wide frequency range
    expect(foldTanpuraTonicFreq(1174.66)).toBeCloseTo(293.665, 2);
    const paSaFreqs = getTanpuraStringFrequencies(523.25, 'pa_sa');
    expect(paSaFreqs[1]).toBeCloseTo(261.625, 2);
    expect(paSaFreqs[0]).toBeCloseTo(261.625 * 0.75, 2);
    expect(paSaFreqs[3]).toBeCloseTo(261.625 * 0.5, 2);

    for (const hz of [82.41, 130.81, 196.0, 261.63, 392.0, 523.25, 880.0, 1174.66]) {
      const rate = computeTanpuraPlaybackRate(hz);
      expect(rate).toBeGreaterThanOrEqual(0.707);
      expect(rate).toBeLessThanOrEqual(1.4143);
    }

    // C4 (261.63 Hz) against measured base Sa (262.4 Hz) -> ~0.997
    expect(computeTanpuraPlaybackRate(261.63)).toBeCloseTo(
      261.63 / TANPURA_BASE_SA_HZ,
      4,
    );

    const engine = new TanpuraEngine();
    expect(mockState.playerInstances).toHaveLength(2);
    expect(mockState.playerInstances[0]?.url).toContain(
      'audio/tanpura/tanpura_g.mp3',
    );
    expect(mockState.playerInstances[1]?.url).toContain(
      'audio/tanpura/tanpura_g.mp3',
    );

    engine.configure({
      enabled: true,
      tuning: 'pa_sa',
      tonicFreq: 392.0, // G4 -> folds to G3 (196 Hz) -> rate ~0.747
      volumeDb: -14,
    });
    expect(mockState.clockStartCalls.count).toBe(1);
    expect(mockState.playerInstances[0]?.playbackRate).toBeCloseTo(
      196.0 / TANPURA_BASE_SA_HZ,
      4,
    );
    expect(mockState.playerInstances[1]?.playbackRate).toBeCloseTo(
      196.0 / TANPURA_BASE_SA_HZ,
      4,
    );

    // Two clock ticks should alternate between playerA and playerB for seamless crossfading
    mockState.clockCallbacks[0]?.(1.0);
    mockState.clockCallbacks[0]?.(9.5);
    expect(mockState.playerInstances[0]?.startCalls).toBe(1);
    expect(mockState.playerInstances[1]?.startCalls).toBe(1);
    expect(mockState.playerInstances[0]?.stopCalls).toBeGreaterThanOrEqual(1);

    // Disable cleanly
    engine.configure({
      enabled: false,
      tuning: 'ma_sa',
      tonicFreq: 392.0,
      volumeDb: -14,
    });
    expect(mockState.clockStopCalls.count).toBeGreaterThanOrEqual(1);

    engine.dispose();
  });

  it('TaalEngine handles unloaded state gracefully without throwing', () => {
    mockState.setAutoLoadSamples(false);
    const engine = new TaalEngine();
    engine.configure({ taal: 'teentaal', volumeDb: -10 });
    engine.scheduleLoop(
      mockState.transport as unknown as Parameters<TaalEngine['scheduleLoop']>[0],
    );

    const repeats = mockState.getRepeatEvents();
    expect(() => repeats[0].callback(1.0)).not.toThrow();
    expect(mockState.playersInstances[0]?.startedKeys).toHaveLength(0);

    engine.dispose();
  });

  it('onSamplesLoadingChange emits true on first voice creation and false once samples finish loading', async () => {
    mockState.setAutoLoadSamples(false);

    const player = createBansuriPlayer();
    const states: boolean[] = [];
    const unsubscribe = player.onSamplesLoadingChange?.((loading) => {
      states.push(loading);
    });

    await player.ensureStarted();
    expect(player.getSamplesLoading?.()).toBe(true);
    expect(states).toEqual([true]);

    // Complete async sample load
    const sampler = mockState.samplers[0];
    expect(sampler).toBeDefined();
    if (sampler) {
      sampler.loaded = true;
      sampler.onload?.();
    }

    expect(player.getSamplesLoading?.()).toBe(false);
    expect(states).toEqual([true, false]);

    unsubscribe?.();
    player.dispose();
  });
});
