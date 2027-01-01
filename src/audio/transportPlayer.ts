import * as Tone from 'tone';
import type { InstrumentKind, ResolvedNote } from '../music/types';
import {
  createInstrumentVoice,
  type InstrumentVoice,
} from './instrumentSynths';
import { TaalEngine } from './taalEngine';
import { TanpuraEngine } from './tanpuraEngine';
import type {
  BansuriPlayerAPI,
  PlaybackCallbacks,
  PlaybackState,
  TaalSettings,
  TanpuraSettings,
} from './types';

const MIN_BPM = 30;
const MAX_BPM = 260;
const DEFAULT_BPM = 96;
const BPM_RAMP_SEC = 0.08;
const DEFAULT_PPQ = 192;
const COMPLETION_TAIL_BEATS = 0.15;
const LEGATO_GATE_RATIO = 0.94;

function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return DEFAULT_BPM;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, bpm));
}

function resolveGlideFromFreq(
  notes: readonly ResolvedNote[],
  index: number,
): number | undefined {
  const current = notes[index];
  const glideKey = current.event.glideFrom;
  if (!glideKey || index <= 0) return undefined;

  const previous = notes[index - 1];
  if (previous.swaraKey === glideKey && Number.isFinite(previous.playbackFreq)) {
    return previous.playbackFreq;
  }
  return undefined;
}

/**
 * Creates a sample-accurate Tone.js Transport player for Sargam Studio.
 * Uses Tone.getTransport() lookahead scheduling and Tone.getDraw().schedule()
 * for UI callbacks (zero setTimeout/setInterval note sequencing), supporting
 * multi-instrument synthesis, Tanpura drone, and Transport-synced Taal rhythms.
 */
export function createBansuriPlayer(): BansuriPlayerAPI {
  const voices: Partial<Record<InstrumentKind, InstrumentVoice>> = {};
  let tanpuraEngine: TanpuraEngine | null = null;
  let taalEngine: TaalEngine | null = null;
  let taalSettings: TaalSettings = { taal: 'off', volumeDb: -10 };

  let state: PlaybackState = 'idle';
  let activeCallbacks: PlaybackCallbacks | undefined;
  let scheduledEventIds: number[] = [];
  let playbackGeneration = 0;
  let disposed = false;
  let activeInstrument: InstrumentKind = 'bansuri';
  const loadingListeners = new Set<(loading: boolean) => void>();

  const getSamplesLoading = (): boolean => {
    const activeVoice = voices[activeInstrument];
    return Boolean(activeVoice?.isLoading?.());
  };

  const notifyLoadingChange = (): void => {
    const isLoading = getSamplesLoading();
    for (const listener of loadingListeners) {
      listener(isLoading);
    }
  };

  const onSamplesLoadingChange = (
    listener: (loading: boolean) => void,
  ): (() => void) => {
    loadingListeners.add(listener);
    return () => {
      loadingListeners.delete(listener);
    };
  };

  const getActiveVoice = (): InstrumentVoice => {
    const kind = activeInstrument;
    let voice = voices[kind];
    if (!voice) {
      voice = createInstrumentVoice(kind, {
        onLoadingChange: () => {
          if (voices[kind]) {
            notifyLoadingChange();
          }
        },
      });
      voices[kind] = voice;
      notifyLoadingChange();
    }
    return voice;
  };

  const releaseAllVoices = (time?: number): void => {
    for (const voice of Object.values(voices)) {
      voice?.releaseAll(time);
    }
  };

  const clearScheduledEvents = (): void => {
    const transport = Tone.getTransport();
    taalEngine?.clear();
    for (const id of scheduledEventIds) {
      transport.clear(id);
    }
    scheduledEventIds = [];
    transport.cancel(0);
  };

  const stopInternal = (emitIdle: boolean): void => {
    playbackGeneration += 1;
    const transport = Tone.getTransport();
    clearScheduledEvents();
    transport.stop();
    releaseAllVoices();

    const prevCallbacks = activeCallbacks;
    activeCallbacks = undefined;

    if (state !== 'idle') {
      state = 'idle';
      if (emitIdle) {
        prevCallbacks?.onStateChange?.('idle');
      }
    }
  };

  const ensureStarted = async (): Promise<void> => {
    if (disposed) return;
    await Tone.start();
    getActiveVoice();
  };

  const playSingleNote = async (
    freq: number,
    durationSec: number,
    glideFromFreq?: number,
  ): Promise<void> => {
    if (disposed) return;
    if (!Number.isFinite(freq) || freq <= 0) return;
    if (!Number.isFinite(durationSec) || durationSec <= 0) return;

    stopInternal(true);
    const generation = playbackGeneration;
    await ensureStarted();
    if (disposed || generation !== playbackGeneration) return;

    getActiveVoice().triggerNote(freq, durationSec, undefined, glideFromFreq);
  };

  const playSection = async (
    notes: readonly ResolvedNote[],
    bpm: number,
    callbacks?: PlaybackCallbacks,
  ): Promise<void> => {
    if (disposed) return;

    stopInternal(true);
    const generation = playbackGeneration;

    if (notes.length === 0) {
      callbacks?.onStateChange?.('idle');
      callbacks?.onComplete?.();
      return;
    }

    await ensureStarted();
    if (disposed || generation !== playbackGeneration) return;

    const transport = Tone.getTransport();
    const draw = Tone.getDraw();
    const safeBpm = clampBpm(bpm);
    const ppq =
      typeof transport.PPQ === 'number' && transport.PPQ > 0
        ? transport.PPQ
        : DEFAULT_PPQ;

    activeCallbacks = callbacks;
    state = 'playing';

    transport.bpm.value = safeBpm;
    transport.position = 0;

    if (taalSettings.taal !== 'off') {
      if (!taalEngine) {
        taalEngine = new TaalEngine();
        taalEngine.configure(taalSettings);
      }
      taalEngine.scheduleLoop(transport);
    }

    let cursorBeat = 0;
    let maxEndBeat = 0;

    notes.forEach((note, index) => {
      const beats =
        Number.isFinite(note.event.beats) && note.event.beats > 0
          ? note.event.beats
          : 1;
      const startBeat =
        Number.isFinite(note.event.startBeat) && note.event.startBeat >= 0
          ? note.event.startBeat
          : cursorBeat;

      cursorBeat = startBeat + beats;
      if (cursorBeat > maxEndBeat) {
        maxEndBeat = cursorBeat;
      }

      const startTicks = Math.round(startBeat * ppq);
      const glideFromFreq = resolveGlideFromFreq(notes, index);

      const eventId = transport.schedule((time: number) => {
        if (disposed || generation !== playbackGeneration) return;

        const currentBpm = clampBpm(transport.bpm.value);
        const durationSec = Math.max(
          0.05,
          ((beats * 60) / currentBpm) * LEGATO_GATE_RATIO,
        );

        getActiveVoice().triggerNote(
          note.playbackFreq,
          durationSec,
          time,
          glideFromFreq,
        );

        draw.schedule(() => {
          if (disposed || generation !== playbackGeneration) return;
          activeCallbacks?.onNoteStart?.(note, index);
        }, time);
      }, `${startTicks}i`);

      scheduledEventIds.push(eventId);
    });

    const completionTicks = Math.round((maxEndBeat + COMPLETION_TAIL_BEATS) * ppq);
    const completionId = transport.schedule((time: number) => {
      if (disposed || generation !== playbackGeneration) return;

      const finishedCallbacks = activeCallbacks;
      clearScheduledEvents();
      transport.stop();
      releaseAllVoices(time);
      state = 'idle';
      activeCallbacks = undefined;

      draw.schedule(() => {
        if (disposed || generation !== playbackGeneration) return;
        finishedCallbacks?.onStateChange?.('idle');
        finishedCallbacks?.onComplete?.();
      }, time);
    }, `${completionTicks}i`);

    scheduledEventIds.push(completionId);

    callbacks?.onStateChange?.('playing');
    transport.start();
  };

  const setBpm = (bpm: number): void => {
    if (disposed) return;
    const clamped = clampBpm(bpm);
    const transport = Tone.getTransport();
    if (typeof transport.bpm.rampTo === 'function') {
      transport.bpm.rampTo(clamped, BPM_RAMP_SEC);
    } else {
      transport.bpm.value = clamped;
    }
  };

  const setInstrument = (instrument: InstrumentKind): void => {
    if (disposed) return;
    if (instrument === activeInstrument) return;
    voices[activeInstrument]?.releaseAll();
    activeInstrument = instrument;
    notifyLoadingChange();
  };

  const getInstrument = (): InstrumentKind => activeInstrument;

  const setTanpura = (options: TanpuraSettings): void => {
    if (disposed) return;
    if (!tanpuraEngine && !options.enabled) return;
    if (!tanpuraEngine) {
      tanpuraEngine = new TanpuraEngine();
    }
    tanpuraEngine.configure(options);
  };

  const setTaal = (options: TaalSettings): void => {
    if (disposed) return;
    taalSettings = { ...options };
    if (!taalEngine && options.taal === 'off') return;
    if (!taalEngine) {
      taalEngine = new TaalEngine();
    }
    taalEngine.configure(options);
    if (state === 'playing' && options.taal !== 'off') {
      taalEngine.scheduleLoop(Tone.getTransport());
    }
  };

  const stop = (): void => {
    stopInternal(true);
  };

  const dispose = (): void => {
    if (disposed) return;
    stopInternal(true);
    disposed = true;

    for (const key of Object.keys(voices) as InstrumentKind[]) {
      voices[key]?.dispose();
      delete voices[key];
    }

    tanpuraEngine?.dispose();
    tanpuraEngine = null;

    taalEngine?.dispose();
    taalEngine = null;
    loadingListeners.clear();
  };

  return {
    ensureStarted,
    playSingleNote,
    playSection,
    setBpm,
    setInstrument,
    getInstrument,
    setTanpura,
    setTaal,
    getSamplesLoading,
    onSamplesLoadingChange,
    stop,
    dispose,
  };
}
