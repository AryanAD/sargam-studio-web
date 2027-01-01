import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './styles/studio.css';
import {
  DEMO_SONGS,
  FLUTE_PROFILES,
  getActiveFluteTonicMidi,
  getGuitarPosition,
  getRecorderFingering,
  midiToFreq,
  midiToWestern,
  resolveSectionNotes,
  type BansuriFingeringMode,
  type FluteProfile,
  type InstrumentKind,
  type NotationMode,
  type SongDocumentV2,
  type TaalId,
  type TanpuraTuning,
} from './music';
import {
  createBansuriPlayer,
  createMicTuner,
  detectFluteScale,
  type BansuriPlayerAPI,
  type FluteDetectionResult,
  type MicPitchReading,
  type MicTunerAPI,
  type PlaybackState,
} from './audio';
import {
  captureTabAudioToFile,
  fetchDirectAudioAsFile,
  isTabAudioCaptureSupported,
  transcribeAudioFile,
} from './analysis';
import {
  deleteSong,
  exportSargamPdf,
  getSavedCustomFlutes,
  importSongFromJsonFile,
  listSavedSongs,
  saveCustomFlute,
  saveSong,
} from './storage';
import {
  AccompanimentBar,
  AddSongModal,
  ControlDeck,
  HeaderBar,
  InstrumentStage,
  MicTunerModal,
  NoteStrip,
  PrintChart,
  SectionBar,
  SourceEmbedBar,
  type SongPickerItem,
  type TabCaptureMeta,
  type TranscribeMeta,
  type TranscribeUrlMeta,
} from './components';

const THEME_STORAGE_KEY = 'sargam-studio-theme';
const DEMO_SONG_IDS = new Set(DEMO_SONGS.map((item) => item.id));
const BUILTIN_FLUTE_IDS = new Set(FLUTE_PROFILES.map((item) => item.id));
const MIC_CALIBRATION_TARGET_READINGS = 8;

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in private browsing
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function getDefaultFluteId(): string {
  const gBase = FLUTE_PROFILES.find((profile) => profile.saMidi === 67);
  return gBase?.id ?? FLUTE_PROFILES[0].id;
}

export function App() {
  const initialSong = DEMO_SONGS[0];

  const [savedSongs, setSavedSongs] = useState<SongDocumentV2[]>([]);
  const [customFlutes, setCustomFlutes] = useState<FluteProfile[]>(() =>
    getSavedCustomFlutes(),
  );

  const [selectedSongId, setSelectedSongId] = useState<string>(initialSong.id);
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    initialSong.sections[0].id,
  );
  const [instrument, setInstrument] = useState<InstrumentKind>('bansuri');
  const [selectedFluteId, setSelectedFluteId] = useState<string>(getDefaultFluteId);
  const [fingeringMode, setFingeringMode] = useState<BansuriFingeringMode>(
    initialSong.defaultFingeringMode ?? 'hindustani_3_closed',
  );
  const [notation, setNotation] = useState<NotationMode>('devanagari');
  const [autoTranspose, setAutoTranspose] = useState<boolean>(true);
  const [bpm, setBpm] = useState<number>(initialSong.bpm);
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [playbackState, setPlaybackState] = useState<PlaybackState>('idle');

  // Accompaniment state (Tanpura drone + Tabla/Metronome taal)
  const [tanpuraEnabled, setTanpuraEnabled] = useState<boolean>(false);
  const [tanpuraTuning, setTanpuraTuning] = useState<TanpuraTuning>('pa_sa');
  const [tanpuraVolumeDb, setTanpuraVolumeDb] = useState<number>(-14);
  const [taal, setTaal] = useState<TaalId>('off');
  const [taalVolumeDb, setTaalVolumeDb] = useState<number>(-10);

  // Add Song Modal state
  const [isAddSongOpen, setIsAddSongOpen] = useState<boolean>(false);
  const [isAddingSong, setIsAddingSong] = useState<boolean>(false);
  const [isCapturingTab, setIsCapturingTab] = useState<boolean>(false);
  const [addSongProgress, setAddSongProgress] = useState<number>(0);
  const [addSongStage, setAddSongStage] = useState<string>('');
  const [addSongError, setAddSongError] = useState<string | null>(null);
  const [isLoadingSamples, setIsLoadingSamples] = useState<boolean>(false);
  const tabCaptureSupported = useMemo(() => isTabAudioCaptureSupported(), []);

  // Mic Tuner & Flute Detector Modal state
  const [isTunerOpen, setIsTunerOpen] = useState<boolean>(false);
  const [isMicListening, setIsMicListening] = useState<boolean>(false);
  const [micReading, setMicReading] = useState<MicPitchReading | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [detectionProgress, setDetectionProgress] = useState<number>(0);
  const [detectedFlute, setDetectedFlute] = useState<FluteDetectionResult | null>(
    null,
  );

  // PDF Export state
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const playerRef = useRef<BansuriPlayerAPI | null>(null);
  const samplesUnsubRef = useRef<(() => void) | null>(null);
  const tabCaptureAbortRef = useRef<AbortController | null>(null);
  const tabCaptureStopRef = useRef<(() => void) | null>(null);
  const tabCaptureCancelledRef = useRef<boolean>(false);
  const micTunerRef = useRef<MicTunerAPI | null>(null);
  const micReadingsRef = useRef<MicPitchReading[]>([]);
  const exportStatusTimerRef = useRef<number | null>(null);
  const instrumentRef = useRef<InstrumentKind>(instrument);
  instrumentRef.current = instrument;
  const taalRef = useRef<{ taal: TaalId; volumeDb: number }>({
    taal,
    volumeDb: taalVolumeDb,
  });
  taalRef.current = { taal, volumeDb: taalVolumeDb };

  const getPlayer = useCallback((): BansuriPlayerAPI => {
    if (!playerRef.current) {
      const player = createBansuriPlayer();
      player.setInstrument(instrumentRef.current);
      if (taalRef.current.taal !== 'off') {
        player.setTaal(taalRef.current);
      }
      if (player.getSamplesLoading) {
        setIsLoadingSamples(player.getSamplesLoading());
      }
      if (player.onSamplesLoadingChange) {
        samplesUnsubRef.current?.();
        samplesUnsubRef.current = player.onSamplesLoadingChange((loading) => {
          setIsLoadingSamples(loading);
        });
      }
      playerRef.current = player;
    }
    return playerRef.current;
  }, []);

  // Load saved songs from IndexedDB / localStorage on mount
  useEffect(() => {
    let active = true;
    void listSavedSongs()
      .then((songs) => {
        if (active) {
          setSavedSongs(songs);
        }
      })
      .catch(() => {
        // Ignore storage read failures; built-in demo songs remain available
      });
    return () => {
      active = false;
    };
  }, []);

  // Cleanup audio player, mic tuner, tab capture, and timers on unmount
  useEffect(() => {
    return () => {
      tabCaptureCancelledRef.current = true;
      tabCaptureAbortRef.current?.abort();
      tabCaptureAbortRef.current = null;
      tabCaptureStopRef.current = null;
      micTunerRef.current?.stop();
      micTunerRef.current = null;
      samplesUnsubRef.current?.();
      samplesUnsubRef.current = null;
      playerRef.current?.dispose();
      playerRef.current = null;
      if (exportStatusTimerRef.current !== null) {
        window.clearTimeout(exportStatusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  const allSongs = useMemo<SongDocumentV2[]>(() => {
    const userSongs = savedSongs.filter((item) => !DEMO_SONG_IDS.has(item.id));
    return [...DEMO_SONGS, ...userSongs];
  }, [savedSongs]);

  const allFluteProfiles = useMemo<FluteProfile[]>(() => {
    const extras = customFlutes.filter((item) => !BUILTIN_FLUTE_IDS.has(item.id));
    return [...FLUTE_PROFILES, ...extras];
  }, [customFlutes]);

  const allFluteProfilesRef = useRef<FluteProfile[]>(allFluteProfiles);
  allFluteProfilesRef.current = allFluteProfiles;

  const song = useMemo(
    () => allSongs.find((item) => item.id === selectedSongId) ?? allSongs[0],
    [allSongs, selectedSongId],
  );

  const canDeleteSong = !DEMO_SONG_IDS.has(song.id);

  const fluteProfile = useMemo(
    () =>
      allFluteProfiles.find((item) => item.id === selectedFluteId) ??
      allFluteProfiles[0],
    [allFluteProfiles, selectedFluteId],
  );

  const songPickerItems: SongPickerItem[] = useMemo(
    () =>
      allSongs.map(({ id, title, artist, detectedKey }) => ({
        id,
        title,
        artist,
        detectedKey,
      })),
    [allSongs],
  );

  // Critical key behavior: autoTranspose only applies to Bansuri; Piano, Recorder,
  // and Guitar always play in the song's actual key.
  const effectiveAutoTranspose = instrument === 'bansuri' ? autoTranspose : false;

  const resolvedSections = useMemo(
    () =>
      song.sections.map((section) => ({
        section,
        notes: resolveSectionNotes(
          section,
          song.tonicMidi,
          fluteProfile,
          fingeringMode,
          effectiveAutoTranspose,
        ),
      })),
    [song, fluteProfile, fingeringMode, effectiveAutoTranspose],
  );

  const activeResolvedSection = useMemo(
    () =>
      resolvedSections.find((item) => item.section.id === selectedSectionId) ??
      resolvedSections[0],
    [resolvedSections, selectedSectionId],
  );

  const activeNotes = activeResolvedSection.notes;
  const safeActiveIndex =
    activeNotes.length > 0
      ? Math.min(Math.max(activeIndex, 0), activeNotes.length - 1)
      : 0;
  const activeNote = activeNotes[safeActiveIndex] ?? null;

  const activeTonicMidi = useMemo(
    () =>
      effectiveAutoTranspose
        ? getActiveFluteTonicMidi(fluteProfile, fingeringMode)
        : song.tonicMidi,
    [effectiveAutoTranspose, fluteProfile, fingeringMode, song.tonicMidi],
  );

  const activeKeyLabel = useMemo(
    () => midiToWestern(activeTonicMidi),
    [activeTonicMidi],
  );

  const recorderFingering = useMemo(
    () => getRecorderFingering(activeNote?.playbackMidi ?? activeTonicMidi),
    [activeNote?.playbackMidi, activeTonicMidi],
  );

  const guitarPosition = useMemo(
    () => getGuitarPosition(activeNote?.playbackMidi ?? activeTonicMidi),
    [activeNote?.playbackMidi, activeTonicMidi],
  );

  // Sync Tanpura drone with active tonic & settings
  useEffect(() => {
    const settings = {
      enabled: tanpuraEnabled,
      tuning: tanpuraTuning,
      tonicFreq: midiToFreq(activeTonicMidi),
      volumeDb: tanpuraVolumeDb,
    };

    if (!tanpuraEnabled) {
      playerRef.current?.setTanpura(settings);
      return;
    }

    let cancelled = false;
    const player = getPlayer();
    void player
      .ensureStarted()
      .then(() => {
        if (!cancelled) {
          player.setTanpura(settings);
        }
      })
      .catch(() => {
        // Ignore AudioContext autoplay errors until next user gesture
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeTonicMidi,
    getPlayer,
    tanpuraEnabled,
    tanpuraTuning,
    tanpuraVolumeDb,
  ]);

  // Sync Taal accompaniment with player
  useEffect(() => {
    if (taal === 'off' && !playerRef.current) return;
    getPlayer().setTaal({ taal, volumeDb: taalVolumeDb });
  }, [getPlayer, taal, taalVolumeDb]);

  const stopPlayback = useCallback(() => {
    playerRef.current?.stop();
    setPlaybackState('idle');
  }, []);

  const selectSongDocument = useCallback(
    (nextSong: SongDocumentV2) => {
      stopPlayback();
      setSelectedSongId(nextSong.id);
      setSelectedSectionId(nextSong.sections[0].id);
      setBpm(nextSong.bpm);
      setFingeringMode(nextSong.defaultFingeringMode ?? 'hindustani_3_closed');
      setActiveIndex(0);
    },
    [stopPlayback],
  );

  const handleSelectSong = useCallback(
    (songId: string) => {
      const nextSong =
        allSongs.find((item) => item.id === songId) ?? allSongs[0];
      selectSongDocument(nextSong);
    },
    [allSongs, selectSongDocument],
  );

  const handleDeleteSong = useCallback(async () => {
    if (!canDeleteSong) return;
    const targetId = song.id;
    stopPlayback();
    try {
      await deleteSong(targetId);
    } catch {
      // Even if storage deletion fails, remove from active view safely
    }
    setSavedSongs((prev) => prev.filter((item) => item.id !== targetId));
    selectSongDocument(DEMO_SONGS[0]);
  }, [canDeleteSong, selectSongDocument, song.id, stopPlayback]);

  const handleSelectSection = useCallback(
    (sectionId: string) => {
      stopPlayback();
      setSelectedSectionId(sectionId);
      setActiveIndex(0);
    },
    [stopPlayback],
  );

  const handleSelectInstrument = useCallback(
    (nextInstrument: InstrumentKind) => {
      stopPlayback();
      setInstrument(nextInstrument);
      playerRef.current?.setInstrument(nextInstrument);
      setActiveIndex(0);
    },
    [stopPlayback],
  );

  const handleSelectFlute = useCallback(
    (fluteId: string) => {
      stopPlayback();
      setSelectedFluteId(fluteId);
    },
    [stopPlayback],
  );

  const handleSelectFingeringMode = useCallback(
    (mode: BansuriFingeringMode) => {
      stopPlayback();
      setFingeringMode(mode);
    },
    [stopPlayback],
  );

  const handleToggleAutoTranspose = useCallback(() => {
    stopPlayback();
    setAutoTranspose((prev) => !prev);
  }, [stopPlayback]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleBpmChange = useCallback((nextBpm: number) => {
    setBpm(nextBpm);
    playerRef.current?.setBpm(nextBpm);
  }, []);

  const handleSelectNote = useCallback(
    (index: number) => {
      const target = activeNotes[index];
      if (!target) return;
      stopPlayback();
      setActiveIndex(index);
      const durationSec = Math.max(
        0.25,
        Math.min(2.5, (target.event.beats * 60) / bpm),
      );
      const prevNote = index > 0 ? activeNotes[index - 1] : undefined;
      const glideFromFreq =
        instrument === 'bansuri' && target.event.glideFrom && prevNote
          ? prevNote.playbackFreq
          : undefined;
      const player = getPlayer();
      player.setInstrument(instrument);
      void player.playSingleNote(
        target.playbackFreq,
        durationSec,
        glideFromFreq,
      );
    },
    [activeNotes, bpm, getPlayer, instrument, stopPlayback],
  );

  const handlePianoKeyClick = useCallback(
    (midi: number) => {
      stopPlayback();
      const player = getPlayer();
      player.setInstrument(instrument);
      void player.playSingleNote(midiToFreq(midi), 0.65);
    },
    [getPlayer, instrument, stopPlayback],
  );

  const handleTogglePlay = useCallback(() => {
    if (playbackState === 'playing') {
      stopPlayback();
      return;
    }
    if (activeNotes.length === 0) return;

    const player = getPlayer();
    player.setInstrument(instrument);
    void player.playSection(activeNotes, bpm, {
      onNoteStart: (_note, idx) => {
        setActiveIndex(idx);
      },
      onStateChange: (state) => {
        setPlaybackState(state);
      },
      onComplete: () => {
        setPlaybackState('idle');
      },
    });
  }, [activeNotes, bpm, getPlayer, instrument, playbackState, stopPlayback]);

  // Add Song helpers
  const persistAndSelectSong = useCallback(
    async (newSong: SongDocumentV2) => {
      await saveSong(newSong);
      setSavedSongs((prev) => [
        newSong,
        ...prev.filter((item) => item.id !== newSong.id),
      ]);
      selectSongDocument(newSong);
      setIsAddSongOpen(false);
      setAddSongProgress(0);
      setAddSongStage('');
      setAddSongError(null);
    },
    [selectSongDocument],
  );

  const handleOpenAddSong = useCallback(() => {
    setAddSongError(null);
    setAddSongProgress(0);
    setAddSongStage('');
    setIsAddSongOpen(true);
  }, []);

  const handleStopTabCapture = useCallback(() => {
    tabCaptureStopRef.current?.();
  }, []);

  const handleCloseAddSong = useCallback(() => {
    if (isCapturingTab) {
      tabCaptureCancelledRef.current = true;
      tabCaptureAbortRef.current?.abort();
      tabCaptureAbortRef.current = null;
      tabCaptureStopRef.current = null;
      setIsCapturingTab(false);
      setIsAddingSong(false);
      setIsAddSongOpen(false);
      setAddSongError(null);
      return;
    }
    if (isAddingSong) return;
    setIsAddSongOpen(false);
    setAddSongError(null);
  }, [isAddingSong, isCapturingTab]);

  const handleTranscribeFile = useCallback(
    async (file: File, meta: TranscribeMeta) => {
      setIsAddingSong(true);
      setAddSongError(null);
      setAddSongProgress(5);
      setAddSongStage('Decoding audio…');
      try {
        const transcribed = await transcribeAudioFile(file, {
          difficulty: meta.difficulty,
          title: meta.title,
          artist: meta.artist,
          startSec: meta.startSec,
          endSec: meta.endSec,
          usePolyphonicSeparation: meta.usePolyphonicSeparation,
          onProgress: (progress, stage) => {
            const pct =
              progress <= 1 ? Math.round(progress * 100) : Math.round(progress);
            setAddSongProgress(Math.max(0, Math.min(100, pct)));
            setAddSongStage(stage);
          },
        });
        await persistAndSelectSong(transcribed);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to transcribe audio file.';
        setAddSongError(message);
      } finally {
        setIsAddingSong(false);
      }
    },
    [persistAndSelectSong],
  );

  const handleCaptureTabAudio = useCallback(
    async (meta: TabCaptureMeta) => {
      setIsAddingSong(true);
      setIsCapturingTab(true);
      setAddSongError(null);
      setAddSongProgress(5);
      setAddSongStage('Select the playing browser tab with audio shared…');

      const controller = new AbortController();
      tabCaptureAbortRef.current = controller;
      tabCaptureStopRef.current = null;
      tabCaptureCancelledRef.current = false;

      try {
        const capturedFile = await captureTabAudioToFile({
          maxDurationSec: 60,
          signal: controller.signal,
          onReady: (stopFn) => {
            tabCaptureStopRef.current = stopFn;
            setAddSongStage('Recording tab audio…');
          },
          onProgress: (elapsedSec, maxSec) => {
            const pct = Math.min(45, Math.round((elapsedSec / maxSec) * 45));
            setAddSongProgress(pct);
            setAddSongStage(
              `Recording tab audio (${Math.round(elapsedSec)}s / ${maxSec}s)…`,
            );
          },
        });

        setIsCapturingTab(false);
        tabCaptureAbortRef.current = null;
        tabCaptureStopRef.current = null;

        if (tabCaptureCancelledRef.current) {
          return;
        }

        setAddSongProgress(50);
        setAddSongStage('Analyzing captured tab audio…');

        const transcribed = await transcribeAudioFile(capturedFile, {
          difficulty: meta.difficulty,
          title: meta.title,
          usePolyphonicSeparation: true,
          sourceUrl: meta.sourceUrl,
          sourcePlatform: meta.sourcePlatform,
          embedUrl: meta.embedUrl,
          onProgress: (progress, stage) => {
            const normalized = progress <= 1 ? progress : progress / 100;
            const pct = Math.round(50 + Math.max(0, Math.min(1, normalized)) * 50);
            setAddSongProgress(Math.max(50, Math.min(100, pct)));
            setAddSongStage(stage);
          },
        });

        await persistAndSelectSong(transcribed);
      } catch (err) {
        if (!tabCaptureCancelledRef.current) {
          const message =
            err instanceof Error
              ? err.message
              : 'Failed to capture and transcribe tab audio.';
          setAddSongError(message);
        }
      } finally {
        tabCaptureAbortRef.current = null;
        tabCaptureStopRef.current = null;
        setIsCapturingTab(false);
        setIsAddingSong(false);
      }
    },
    [persistAndSelectSong],
  );

  const handleTranscribeUrl = useCallback(
    async (url: string, meta: TranscribeUrlMeta) => {
      setIsAddingSong(true);
      setAddSongError(null);
      setAddSongProgress(10);
      setAddSongStage('Fetching remote audio…');
      try {
        const remoteFile = await fetchDirectAudioAsFile(url);
        setAddSongProgress(25);
        setAddSongStage('Analyzing audio…');
        const transcribed = await transcribeAudioFile(remoteFile, {
          difficulty: meta.difficulty,
          title: meta.title,
          usePolyphonicSeparation: true,
          sourceUrl: url,
          sourcePlatform: 'audio_url',
          onProgress: (progress, stage) => {
            const normalized = progress <= 1 ? progress : progress / 100;
            const pct = Math.round(25 + Math.max(0, Math.min(1, normalized)) * 75);
            setAddSongProgress(Math.max(25, Math.min(100, pct)));
            setAddSongStage(stage);
          },
        });
        await persistAndSelectSong(transcribed);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to fetch and analyze audio URL.';
        setAddSongError(message);
      } finally {
        setIsAddingSong(false);
      }
    },
    [persistAndSelectSong],
  );

  const handleImportJson = useCallback(
    async (jsonText: string) => {
      setIsAddingSong(true);
      setAddSongError(null);
      setAddSongProgress(40);
      setAddSongStage('Validating song JSON…');
      try {
        const jsonFile = new File([jsonText], 'imported-song.json', {
          type: 'application/json',
        });
        const imported = await importSongFromJsonFile(jsonFile);
        await persistAndSelectSong(imported);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to import song JSON.';
        setAddSongError(message);
      } finally {
        setIsAddingSong(false);
      }
    },
    [persistAndSelectSong],
  );

  // Mic Tuner & Flute Scale Detector handlers
  const stopMic = useCallback(() => {
    micTunerRef.current?.stop();
    setIsMicListening(false);
  }, []);

  const handleStartMic = useCallback(async () => {
    setMicError(null);
    setDetectedFlute(null);
    setDetectionProgress(0);
    micReadingsRef.current = [];

    if (!micTunerRef.current) {
      micTunerRef.current = createMicTuner();
    }

    try {
      await micTunerRef.current.start(
        (reading) => {
          setMicReading(reading);
          const nextReadings = [...micReadingsRef.current, reading].slice(-12);
          micReadingsRef.current = nextReadings;

          const detected = detectFluteScale(
            nextReadings,
            allFluteProfilesRef.current,
          );
          if (detected) {
            setDetectedFlute(detected);
            setDetectionProgress(100);
          } else {
            const pct = Math.min(
              95,
              Math.round(
                (nextReadings.length / MIC_CALIBRATION_TARGET_READINGS) * 100,
              ),
            );
            setDetectionProgress(pct);
          }
        },
        (error) => {
          setMicError(error.message);
          setIsMicListening(false);
        },
      );
      setIsMicListening(micTunerRef.current.isRunning());
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not access microphone. Check browser permissions.';
      setMicError(message);
      setIsMicListening(false);
    }
  }, []);

  const handleOpenTuner = useCallback(() => {
    setMicError(null);
    setMicReading(null);
    setDetectedFlute(null);
    setDetectionProgress(0);
    setIsTunerOpen(true);
  }, []);

  const handleCloseTuner = useCallback(() => {
    stopMic();
    setIsTunerOpen(false);
  }, [stopMic]);

  const handleUseDetectedFlute = useCallback(
    (profile: FluteProfile) => {
      if (profile.isCustom || !BUILTIN_FLUTE_IDS.has(profile.id)) {
        try {
          saveCustomFlute(profile);
          setCustomFlutes(getSavedCustomFlutes());
        } catch {
          setCustomFlutes((prev) => [
            profile,
            ...prev.filter((item) => item.id !== profile.id),
          ]);
        }
      }
      stopPlayback();
      setSelectedFluteId(profile.id);
      setFingeringMode('hindustani_3_closed');
      handleCloseTuner();
    },
    [handleCloseTuner, stopPlayback],
  );

  // PDF Export & Print handlers
  const handleDownloadPdf = useCallback(async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    setExportStatus(null);
    if (exportStatusTimerRef.current !== null) {
      window.clearTimeout(exportStatusTimerRef.current);
      exportStatusTimerRef.current = null;
    }

    try {
      const result = await exportSargamPdf({
        song,
        bpm,
        fluteProfile,
        fingeringMode,
        notation,
        resolvedSections,
      });

      const statusText =
        result.method === 'share'
          ? 'Opened Share Sheet'
          : result.method === 'download'
            ? 'Saved PDF'
            : 'PDF ready';
      setExportStatus(statusText);
    } catch {
      setExportStatus('PDF export failed');
    } finally {
      setIsExportingPdf(false);
      exportStatusTimerRef.current = window.setTimeout(() => {
        setExportStatus(null);
        exportStatusTimerRef.current = null;
      }, 3500);
    }
  }, [
    bpm,
    fingeringMode,
    fluteProfile,
    isExportingPdf,
    notation,
    resolvedSections,
    song,
  ]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isAddSongOpen || isTunerOpen) return;

      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'SELECT' ||
          tag === 'TEXTAREA' ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (event.code === 'Space') {
        event.preventDefault();
        handleTogglePlay();
      } else if (event.key === 'ArrowRight' && activeNotes.length > 0) {
        event.preventDefault();
        const nextIdx = (safeActiveIndex + 1) % activeNotes.length;
        handleSelectNote(nextIdx);
      } else if (event.key === 'ArrowLeft' && activeNotes.length > 0) {
        event.preventDefault();
        const prevIdx =
          (safeActiveIndex - 1 + activeNotes.length) % activeNotes.length;
        handleSelectNote(prevIdx);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeNotes.length,
    handleSelectNote,
    handleTogglePlay,
    isAddSongOpen,
    isTunerOpen,
    safeActiveIndex,
  ]);

  return (
    <>
      <div className="studio-shell no-print">
        <HeaderBar
          songs={songPickerItems}
          selectedSongId={song.id}
          onSelectSong={handleSelectSong}
          instrument={instrument}
          onSelectInstrument={handleSelectInstrument}
          fluteProfiles={allFluteProfiles}
          selectedFluteId={fluteProfile.id}
          onSelectFlute={handleSelectFlute}
          fingeringMode={fingeringMode}
          onSelectFingeringMode={handleSelectFingeringMode}
          notation={notation}
          onSelectNotation={setNotation}
          autoTranspose={autoTranspose}
          onToggleAutoTranspose={handleToggleAutoTranspose}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenAddSong={handleOpenAddSong}
          onOpenTuner={handleOpenTuner}
          canDeleteSong={canDeleteSong}
          onDeleteSong={handleDeleteSong}
          activeKeyLabel={activeKeyLabel}
          isLoadingSamples={isLoadingSamples}
        />

        {song.embedUrl && (
          <SourceEmbedBar
            embedUrl={song.embedUrl}
            sourceUrl={song.sourceUrl}
            sourcePlatform={song.sourcePlatform}
            songTitle={song.title}
          />
        )}

        <InstrumentStage
          instrument={instrument}
          onInstrumentChange={handleSelectInstrument}
          activeNote={activeNote}
          notation={notation}
          tonicMidi={activeTonicMidi}
          fluteProfile={fluteProfile}
          fingeringMode={fingeringMode}
          recorderFingering={recorderFingering}
          guitarPosition={guitarPosition}
          onPianoKeyClick={handlePianoKeyClick}
          isLoadingSamples={isLoadingSamples}
        />

        <ControlDeck
          isPlaying={playbackState === 'playing'}
          bpm={bpm}
          onTogglePlay={handleTogglePlay}
          onBpmChange={handleBpmChange}
          onDownloadPdf={handleDownloadPdf}
          isExportingPdf={isExportingPdf}
          exportStatus={exportStatus}
          onPrint={handlePrint}
        />

        <AccompanimentBar
          tanpuraEnabled={tanpuraEnabled}
          tanpuraTuning={tanpuraTuning}
          tonicLabel={activeKeyLabel}
          tanpuraVolumeDb={tanpuraVolumeDb}
          onToggleTanpura={() => setTanpuraEnabled((prev) => !prev)}
          onTanpuraTuningChange={setTanpuraTuning}
          onTanpuraVolumeChange={setTanpuraVolumeDb}
          taal={taal}
          taalVolumeDb={taalVolumeDb}
          onTaalChange={setTaal}
          onTaalVolumeChange={setTaalVolumeDb}
          isLoadingSamples={isLoadingSamples}
        />

        <SectionBar
          sections={song.sections}
          activeSectionId={activeResolvedSection.section.id}
          onSelectSection={handleSelectSection}
        />

        <NoteStrip
          notes={activeNotes}
          activeIndex={safeActiveIndex}
          notation={notation}
          isPlaying={playbackState === 'playing'}
          onSelectNote={handleSelectNote}
        />
      </div>

      <AddSongModal
        isOpen={isAddSongOpen}
        onClose={handleCloseAddSong}
        onTranscribeFile={handleTranscribeFile}
        onCaptureTabAudio={handleCaptureTabAudio}
        onStopTabCapture={handleStopTabCapture}
        isCapturingTab={isCapturingTab}
        tabCaptureSupported={tabCaptureSupported}
        onTranscribeUrl={handleTranscribeUrl}
        onImportJson={handleImportJson}
        isBusy={isAddingSong}
        progress={addSongProgress}
        progressStage={addSongStage}
        error={addSongError}
      />

      <MicTunerModal
        isOpen={isTunerOpen}
        onClose={handleCloseTuner}
        isListening={isMicListening}
        onStartMic={handleStartMic}
        onStopMic={stopMic}
        reading={micReading}
        micError={micError}
        detectionProgress={detectionProgress}
        detectedFlute={detectedFlute}
        onUseDetectedFlute={handleUseDetectedFlute}
        targetNote={activeNote}
        notation={notation}
      />

      <PrintChart
        song={song}
        bpm={bpm}
        fluteProfile={fluteProfile}
        fingeringMode={fingeringMode}
        notation={notation}
        resolvedSections={resolvedSections}
      />
    </>
  );
}

export default App;
