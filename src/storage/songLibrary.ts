import type { FluteProfile, SongDocumentV2 } from '../music/types';
import { validateSongDocument } from '../music/validator';

const DB_NAME = 'sargam-studio-library';
const DB_VERSION = 1;
const SONGS_STORE = 'songs';

const SONGS_FALLBACK_KEY = 'sargam-studio:saved-songs:v2';
const CUSTOM_FLUTES_KEY = 'sargam-studio:custom-flutes:v1';

const memorySongs = new Map<string, SongDocumentV2>();
let memoryCustomFlutes: FluteProfile[] = [];

function slugifyFilename(value: string, fallback = 'sargam-song'): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    const storage = globalThis.localStorage;
    if (
      !storage ||
      typeof storage.getItem !== 'function' ||
      typeof storage.setItem !== 'function'
    ) {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

function sortSongsNewestFirst(songs: SongDocumentV2[]): SongDocumentV2[] {
  return [...songs].sort((a, b) => {
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (Number.isFinite(timeDiff) && timeDiff !== 0) {
      return timeDiff;
    }
    return a.title.localeCompare(b.title);
  });
}

function sanitizeSongList(raw: unknown): SongDocumentV2[] {
  if (!Array.isArray(raw)) return [];
  const valid: SongDocumentV2[] = [];
  for (const item of raw) {
    try {
      valid.push(validateSongDocument(item));
    } catch {
      // Skip corrupted entries rather than failing the entire library read.
    }
  }
  return sortSongsNewestFirst(valid);
}

function readFallbackSongs(): SongDocumentV2[] {
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      const serialized = storage.getItem(SONGS_FALLBACK_KEY);
      if (!serialized) return [];
      return sanitizeSongList(JSON.parse(serialized));
    } catch {
      // Fall through to in-memory map if localStorage throws or has invalid JSON.
    }
  }
  return sortSongsNewestFirst(Array.from(memorySongs.values()));
}

function writeFallbackSongs(songs: SongDocumentV2[]): void {
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(SONGS_FALLBACK_KEY, JSON.stringify(songs));
      return;
    } catch {
      // Fall through to in-memory map on quota/security error.
    }
  }
  memorySongs.clear();
  for (const song of songs) {
    memorySongs.set(song.id, song);
  }
}

function openSongsDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined' || indexedDB === null) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(SONGS_STORE)) {
          db.createObjectStore(SONGS_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function runIdbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

export async function listSavedSongs(): Promise<SongDocumentV2[]> {
  const db = await openSongsDb();
  if (db) {
    try {
      const tx = db.transaction(SONGS_STORE, 'readonly');
      const store = tx.objectStore(SONGS_STORE);
      const records = await runIdbRequest(store.getAll());
      db.close();
      return sanitizeSongList(records);
    } catch {
      db.close();
      // Fall back to localStorage / memory if transaction fails.
    }
  }

  return readFallbackSongs();
}

export async function saveSong(song: SongDocumentV2): Promise<void> {
  const validated = validateSongDocument(song);

  const db = await openSongsDb();
  if (db) {
    try {
      const tx = db.transaction(SONGS_STORE, 'readwrite');
      const store = tx.objectStore(SONGS_STORE);
      await runIdbRequest(store.put(validated));
      db.close();
      return;
    } catch {
      db.close();
      // Fall back to localStorage / memory if transaction fails.
    }
  }

  const existing = readFallbackSongs().filter((item) => item.id !== validated.id);
  writeFallbackSongs([validated, ...existing]);
}

export async function deleteSong(songId: string): Promise<void> {
  if (!songId) return;

  const db = await openSongsDb();
  if (db) {
    try {
      const tx = db.transaction(SONGS_STORE, 'readwrite');
      const store = tx.objectStore(SONGS_STORE);
      await runIdbRequest(store.delete(songId));
      db.close();
      return;
    } catch {
      db.close();
      // Fall back to localStorage / memory if transaction fails.
    }
  }

  const remaining = readFallbackSongs().filter((item) => item.id !== songId);
  writeFallbackSongs(remaining);
}

export function exportSongAsJson(song: SongDocumentV2): void {
  const validated = validateSongDocument(song);
  const json = JSON.stringify(validated, null, 2);
  const filename = `${slugifyFilename(validated.title || validated.id)}-sargam.json`;

  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }

  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 10_000);
}

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

export async function importSongFromJsonFile(file: File): Promise<SongDocumentV2> {
  const rawText = await readFileAsText(file);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Malformed JSON';
    throw new Error(`Invalid song JSON file: ${detail}`);
  }
  return validateSongDocument(parsed);
}

function isValidFluteProfile(value: unknown): value is FluteProfile {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    rec.id.trim().length > 0 &&
    typeof rec.name === 'string' &&
    rec.name.trim().length > 0 &&
    typeof rec.saMidi === 'number' &&
    Number.isFinite(rec.saMidi) &&
    rec.saMidi >= 24 &&
    rec.saMidi <= 108 &&
    typeof rec.lengthInches === 'string'
  );
}

export function getSavedCustomFlutes(): FluteProfile[] {
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      const raw = storage.getItem(CUSTOM_FLUTES_KEY);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(isValidFluteProfile)
        .map((profile) => ({ ...profile, isCustom: true }));
    } catch {
      // Fall through to in-memory list.
    }
  }
  return memoryCustomFlutes.map((profile) => ({ ...profile, isCustom: true }));
}

export function saveCustomFlute(profile: FluteProfile): void {
  if (!isValidFluteProfile(profile)) {
    throw new Error('Invalid FluteProfile: id, name, saMidi, and lengthInches are required');
  }

  const normalized: FluteProfile = {
    ...profile,
    id: profile.id.trim(),
    name: profile.name.trim(),
    saMidi: Math.round(profile.saMidi),
    lengthInches: profile.lengthInches.trim(),
    isCustom: true,
  };

  const normalizedNameKey = normalized.name.toLowerCase();
  const existing = getSavedCustomFlutes().filter(
    (item) =>
      item.id !== normalized.id &&
      !(item.saMidi === normalized.saMidi && item.name.trim().toLowerCase() === normalizedNameKey),
  );
  const next = [normalized, ...existing];

  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(CUSTOM_FLUTES_KEY, JSON.stringify(next));
      return;
    } catch {
      // Fall through to in-memory list on quota/security error.
    }
  }
  memoryCustomFlutes = next;
}
