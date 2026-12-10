import { useCallback, useEffect, useState } from 'react';
import type { DayOfWeek } from '../../shared/types.ts';

const PREFERENCES_STORAGE_KEY = 'spaceslot_local_prefs_v1';

export interface SavedRoomSearch {
  id: string;
  name: string;
  date?: string;
  day?: DayOfWeek | '';
  startTime: string;
  endTime: string;
  blockId: string;
  floor: string;
  roomType: string;
  searchQuery: string;
  createdAt: string;
}

export interface LocalPreferences {
  favouriteRoomIds: string[];
  savedSearches: SavedRoomSearch[];
}

const DEFAULT_PREFERENCES: LocalPreferences = {
  favouriteRoomIds: [],
  savedSearches: [],
};

function readPreferencesFromStorage(): LocalPreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_PREFERENCES;
  }
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<LocalPreferences>;
    return {
      favouriteRoomIds: Array.isArray(parsed.favouriteRoomIds)
        ? parsed.favouriteRoomIds.filter((id): id is string => typeof id === 'string')
        : [],
      savedSearches: Array.isArray(parsed.savedSearches)
        ? parsed.savedSearches.filter(
            (item): item is SavedRoomSearch =>
              Boolean(item) &&
              typeof item.id === 'string' &&
              typeof item.name === 'string' &&
              typeof item.startTime === 'string' &&
              typeof item.endTime === 'string',
          )
        : [],
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function writePreferencesToStorage(prefs: LocalPreferences): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    // Store only room IDs and room search filter presets — never tokens, passwords, or account data.
    window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
}

export function useLocalPreferences() {
  const [preferences, setPreferences] = useState<LocalPreferences>(readPreferencesFromStorage);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === PREFERENCES_STORAGE_KEY) {
        setPreferences(readPreferencesFromStorage());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const toggleFavouriteRoom = useCallback((roomId: string) => {
    setPreferences((prev) => {
      const exists = prev.favouriteRoomIds.includes(roomId);
      const next: LocalPreferences = {
        ...prev,
        favouriteRoomIds: exists
          ? prev.favouriteRoomIds.filter((id) => id !== roomId)
          : [...prev.favouriteRoomIds, roomId],
      };
      writePreferencesToStorage(next);
      return next;
    });
  }, []);

  const removeFavouriteRoom = useCallback((roomId: string) => {
    setPreferences((prev) => {
      const next: LocalPreferences = {
        ...prev,
        favouriteRoomIds: prev.favouriteRoomIds.filter((id) => id !== roomId),
      };
      writePreferencesToStorage(next);
      return next;
    });
  }, []);

  const saveSearch = useCallback((search: Omit<SavedRoomSearch, 'id' | 'createdAt'>) => {
    setPreferences((prev) => {
      const newEntry: SavedRoomSearch = {
        ...search,
        id: `search-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      const next: LocalPreferences = {
        ...prev,
        savedSearches: [newEntry, ...prev.savedSearches].slice(0, 12),
      };
      writePreferencesToStorage(next);
      return next;
    });
  }, []);

  const removeSavedSearch = useCallback((searchId: string) => {
    setPreferences((prev) => {
      const next: LocalPreferences = {
        ...prev,
        savedSearches: prev.savedSearches.filter((s) => s.id !== searchId),
      };
      writePreferencesToStorage(next);
      return next;
    });
  }, []);

  const clearAllPreferences = useCallback(() => {
    setPreferences(DEFAULT_PREFERENCES);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.removeItem(PREFERENCES_STORAGE_KEY);
      } catch {
        // Ignore gracefully
      }
    }
  }, []);

  return {
    favouriteRoomIds: preferences.favouriteRoomIds,
    savedSearches: preferences.savedSearches,
    toggleFavouriteRoom,
    removeFavouriteRoom,
    saveSearch,
    removeSavedSearch,
    clearAllPreferences,
  };
}
