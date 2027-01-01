import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './styles/studio.css';
import {
  DEMO_SONGS,
  FLUTE_PROFILES,
  getActiveFluteTonicMidi,
  getGuitarPosition,
  getRecorderFingering,
  midiToFreq,
  resolveSectionNotes,
  type BansuriFingeringMode,
  type InstrumentKind,
  type NotationMode,
} from './music';
import {
  createBansuriPlayer,
  type BansuriPlayerAPI,
  type PlaybackState,
} from './audio';
import {
  ControlDeck,
  HeaderBar,
  InstrumentStage,
  NoteStrip,
  PrintChart,
  SectionBar,
  type SongPickerItem,
} from './components';

const THEME_STORAGE_KEY = 'sargam-studio-theme';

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

  const playerRef = useRef<BansuriPlayerAPI | null>(null);

  const getPlayer = useCallback((): BansuriPlayerAPI => {
    if (!playerRef.current) {
      playerRef.current = createBansuriPlayer();
    }
    return playerRef.current;
  }, []);

  useEffect(() => {
    return () => {
      playerRef.current?.dispose();
      playerRef.current = null;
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

  const song = useMemo(
    () => DEMO_SONGS.find((item) => item.id === selectedSongId) ?? DEMO_SONGS[0],
    [selectedSongId],
  );

  const fluteProfile = useMemo(
    () =>
      FLUTE_PROFILES.find((item) => item.id === selectedFluteId) ?? FLUTE_PROFILES[0],
    [selectedFluteId],
  );

  const songPickerItems: SongPickerItem[] = useMemo(
    () =>
      DEMO_SONGS.map(({ id, title, artist, detectedKey }) => ({
        id,
        title,
        artist,
        detectedKey,
      })),
    [],
  );

  const resolvedSections = useMemo(
    () =>
      song.sections.map((section) => ({
        section,
        notes: resolveSectionNotes(
          section,
          song.tonicMidi,
          fluteProfile,
          fingeringMode,
          autoTranspose,
        ),
      })),
    [song, fluteProfile, fingeringMode, autoTranspose],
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
      autoTranspose
        ? getActiveFluteTonicMidi(fluteProfile, fingeringMode)
        : song.tonicMidi,
    [autoTranspose, fluteProfile, fingeringMode, song.tonicMidi],
  );

  const recorderFingering = useMemo(
    () => getRecorderFingering(activeNote?.playbackMidi ?? activeTonicMidi),
    [activeNote?.playbackMidi, activeTonicMidi],
  );

  const guitarPosition = useMemo(
    () => getGuitarPosition(activeNote?.playbackMidi ?? activeTonicMidi),
    [activeNote?.playbackMidi, activeTonicMidi],
  );

  const stopPlayback = useCallback(() => {
    playerRef.current?.stop();
    setPlaybackState('idle');
  }, []);

  const handleSelectSong = useCallback(
    (songId: string) => {
      stopPlayback();
      const nextSong =
        DEMO_SONGS.find((item) => item.id === songId) ?? DEMO_SONGS[0];
      setSelectedSongId(nextSong.id);
      setSelectedSectionId(nextSong.sections[0].id);
      setBpm(nextSong.bpm);
      setFingeringMode(nextSong.defaultFingeringMode ?? 'hindustani_3_closed');
      setActiveIndex(0);
    },
    [stopPlayback],
  );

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
      const durationSec = Math.max(0.25, Math.min(2.5, (target.event.beats * 60) / bpm));
      const prevNote = index > 0 ? activeNotes[index - 1] : undefined;
      const glideFromFreq =
        target.event.glideFrom && prevNote ? prevNote.playbackFreq : undefined;
      void getPlayer().playSingleNote(
        target.playbackFreq,
        durationSec,
        glideFromFreq,
      );
    },
    [activeNotes, bpm, getPlayer, stopPlayback],
  );

  const handlePianoKeyClick = useCallback(
    (midi: number) => {
      stopPlayback();
      void getPlayer().playSingleNote(midiToFreq(midi), 0.65);
    },
    [getPlayer, stopPlayback],
  );

  const handleTogglePlay = useCallback(() => {
    if (playbackState === 'playing') {
      stopPlayback();
      return;
    }
    if (activeNotes.length === 0) return;

    void getPlayer().playSection(activeNotes, bpm, {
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
  }, [activeNotes, bpm, getPlayer, playbackState, stopPlayback]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
  }, [activeNotes.length, handleSelectNote, handleTogglePlay, safeActiveIndex]);

  return (
    <>
      <div className="studio-shell no-print">
        <HeaderBar
          songs={songPickerItems}
          selectedSongId={song.id}
          onSelectSong={handleSelectSong}
          instrument={instrument}
          onSelectInstrument={handleSelectInstrument}
          fluteProfiles={[...FLUTE_PROFILES]}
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
        />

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
        />

        <ControlDeck
          isPlaying={playbackState === 'playing'}
          bpm={bpm}
          onTogglePlay={handleTogglePlay}
          onBpmChange={handleBpmChange}
          onPrint={handlePrint}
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
