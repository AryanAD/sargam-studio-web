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

  const voiceCalls = {
    mono: [] as Array<{ freq: number; duration: number; time?: number }>,
    poly: [] as Array<{ freq: number; duration: number; time?: number }>,
    fm: [] as Array<{ freq: number; duration: number; time?: number }>,
    pluck: [] as Array<{ freq: number; duration: number; time?: number }>,
    synth: [] as Array<{ freq: number; duration: number; time?: number }>,
    membrane: [] as Array<{ note: string | number; duration: string | number }>,
    noiseSynth: [] as Array<{ duration: string | number }>,
    polyReleaseAll: 0,
    fmRelease: 0,
    pluckRelease: 0,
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
      voiceCalls.mono.length = 0;
      voiceCalls.poly.length = 0;
      voiceCalls.fm.length = 0;
      voiceCalls.pluck.length = 0;
      voiceCalls.synth.length = 0;
      voiceCalls.membrane.length = 0;
      voiceCalls.noiseSynth.length = 0;
      voiceCalls.polyReleaseAll = 0;
      voiceCalls.fmRelease = 0;
      voiceCalls.pluckRelease = 0;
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
    triggerRelease = vi.fn();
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

  class MockFMSynth extends MockNode {
    triggerAttackRelease = vi.fn(
      (freq: number, duration: number, time?: number) => {
        mockState.voiceCalls.fm.push({ freq, duration, time });
      },
    );
    triggerRelease = vi.fn(() => {
      mockState.voiceCalls.fmRelease += 1;
    });
  }

  class MockPluckSynth extends MockNode {
    triggerAttackRelease = vi.fn(
      (freq: number, duration: number, time?: number) => {
        mockState.voiceCalls.pluck.push({ freq, duration, time });
      },
    );
    triggerAttack = vi.fn();
    triggerRelease = vi.fn(() => {
      mockState.voiceCalls.pluckRelease += 1;
    });
  }

  class MockMembraneSynth extends MockNode {
    triggerAttackRelease = vi.fn(
      (note: string | number, duration: string | number) => {
        mockState.voiceCalls.membrane.push({ note, duration });
      },
    );
  }

  class MockNoiseSynth extends MockNode {
    triggerAttackRelease = vi.fn((duration: string | number) => {
      mockState.voiceCalls.noiseSynth.push({ duration });
    });
  }

  class MockClock extends MockNode {
    constructor(callback: (time: number) => void) {
      super();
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
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    };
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
  class MockGain extends MockNode {}
  class MockReverb extends MockNode {}
  class MockLimiter extends MockNode {}

  return {
    start: mockState.startFn,
    now: mockState.nowFn,
    getTransport: () => mockState.transport,
    getDraw: () => mockState.draw,
    MonoSynth: MockMonoSynth,
    Synth: MockSynth,
    PolySynth: MockPolySynth,
    FMSynth: MockFMSynth,
    PluckSynth: MockPluckSynth,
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

import {
  foldTanpuraTonicFreq,
  getTanpuraStringFrequencies,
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
    // Fundamental + 2nd harmonic for each note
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

    // First call is fundamental at exact 523.25 Hz, second is 2nd harmonic at 1046.5 Hz
    expect(mockState.triggerAttackReleaseCalls[0]?.freq).toBe(523.25);
    expect(mockState.triggerAttackReleaseCalls[0]?.duration).toBe(0.75);
    expect(mockState.triggerAttackReleaseCalls[1]?.freq).toBe(1046.5);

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

  it('switches instruments (piano, recorder, guitar, bansuri), invokes distinct voices, and releases prior audio', async () => {
    const player = createBansuriPlayer();
    expect(player.getInstrument()).toBe('bansuri');

    // Play bansuri first -> MonoSynth
    await player.playSingleNote(440, 0.5);
    expect(mockState.voiceCalls.mono.length).toBeGreaterThan(0);

    // Switch to piano -> releases bansuri, plays PolySynth
    const prevReleases = mockState.triggerReleaseCalls.length;
    player.setInstrument('piano');
    expect(player.getInstrument()).toBe('piano');
    expect(mockState.triggerReleaseCalls.length).toBeGreaterThan(prevReleases);

    await player.playSingleNote(523.25, 0.6);
    expect(mockState.voiceCalls.poly.length).toBeGreaterThan(0);
    expect(mockState.voiceCalls.poly[0]?.freq).toBe(523.25);

    // Switch to recorder -> releases piano, plays FMSynth
    player.setInstrument('recorder');
    expect(player.getInstrument()).toBe('recorder');
    expect(mockState.voiceCalls.polyReleaseAll).toBeGreaterThan(0);

    await player.playSingleNote(587.33, 0.5);
    expect(mockState.voiceCalls.fm.length).toBeGreaterThan(0);
    expect(mockState.voiceCalls.fm[0]?.freq).toBe(587.33);

    // Switch to guitar -> releases recorder, plays PluckSynth
    player.setInstrument('guitar');
    expect(player.getInstrument()).toBe('guitar');
    expect(mockState.voiceCalls.fmRelease).toBeGreaterThan(0);

    await player.playSingleNote(329.63, 0.7);
    expect(mockState.voiceCalls.pluck.length).toBeGreaterThan(0);
    expect(mockState.voiceCalls.pluck[0]?.freq).toBe(329.63);

    // Switch back to bansuri -> releases guitar
    player.setInstrument('bansuri');
    expect(player.getInstrument()).toBe('bansuri');
    expect(mockState.voiceCalls.pluckRelease).toBeGreaterThan(0);

    player.dispose();
  });

  it('setTanpura() and setTaal() update cleanly without breaking section playback', async () => {
    const player = createBansuriPlayer();

    // Verify tanpura octave folding & just-intonation ratios
    expect(foldTanpuraTonicFreq(1174.66)).toBeCloseTo(293.665, 2);
    const paSaFreqs = getTanpuraStringFrequencies(523.25, 'pa_sa');
    expect(paSaFreqs[1]).toBeCloseTo(261.625, 2);
    expect(paSaFreqs[0]).toBeCloseTo(261.625 * 0.75, 2);
    expect(paSaFreqs[3]).toBeCloseTo(261.625 * 0.5, 2);

    // Enable Tanpura drone
    player.setTanpura({
      enabled: true,
      tuning: 'pa_sa',
      tonicFreq: 523.25,
      volumeDb: -14,
    });
    expect(mockState.clockStartCalls.count).toBe(1);

    // Simulate a Tanpura clock tick
    mockState.clockCallbacks[0]?.(1.0);
    expect(mockState.voiceCalls.synth.length).toBeGreaterThan(0);

    // Configure Taal before starting section
    player.setTaal({ taal: 'keherwa', volumeDb: -10 });

    const notes = [makeResolvedNote('n1', 'S', 440, 0, 1)];
    const onNoteStart = vi.fn();
    await player.playSection(notes, 100, { onNoteStart });

    // Taal repeat loop scheduled alongside section notes
    const repeats = mockState.getRepeatEvents();
    expect(repeats).toHaveLength(1);
    repeats[0].callback(1.0); // beat 1: Dha (Dayan + Bayan)
    repeats[0].callback(1.6); // beat 2: Ge (Bayan)
    repeats[0].callback(2.2); // beat 3: Na (Dayan)
    repeats[0].callback(2.8); // beat 4: Ti (Slap)
    expect(mockState.voiceCalls.membrane.length).toBeGreaterThan(0);
    expect(mockState.voiceCalls.noiseSynth.length).toBeGreaterThan(0);

    // Section note still plays normally
    const scheduled = mockState.getScheduledEvents();
    scheduled[0].callback(1.0);
    expect(onNoteStart).toHaveBeenCalledWith(notes[0], 0);

    // Disable Taal and Tanpura cleanly
    player.setTaal({ taal: 'off', volumeDb: -10 });
    expect(mockState.getRepeatEvents()).toHaveLength(0);

    player.setTanpura({
      enabled: false,
      tuning: 'ma_sa',
      tonicFreq: 523.25,
      volumeDb: -14,
    });
    expect(mockState.clockStopCalls.count).toBeGreaterThanOrEqual(1);

    player.dispose();
  });
});
