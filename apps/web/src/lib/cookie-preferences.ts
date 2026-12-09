export const COOKIE_PREFERENCES_KEY = 'vidyalayaa.cookie_preferences';

export interface CookiePreferences {
  essential: true;
  preferences: boolean;
  diagnostics: boolean;
  updatedAt: string | null;
}

export const defaultCookiePreferences: CookiePreferences = {
  essential: true,
  preferences: true,
  diagnostics: true,
  updatedAt: null,
};

const listeners = new Set<() => void>();

function storageAvailable(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function normalizeCookiePreferences(raw: unknown): CookiePreferences {
  if (!raw || typeof raw !== 'object') return { ...defaultCookiePreferences };
  const record = raw as Record<string, unknown>;
  return {
    essential: true,
    preferences: typeof record.preferences === 'boolean' ? record.preferences : true,
    diagnostics: typeof record.diagnostics === 'boolean' ? record.diagnostics : true,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
  };
}

export function readCookiePreferences(): CookiePreferences {
  const storage = storageAvailable();
  if (!storage) return { ...defaultCookiePreferences };
  try {
    const raw = storage.getItem(COOKIE_PREFERENCES_KEY);
    if (!raw) return { ...defaultCookiePreferences };
    return normalizeCookiePreferences(JSON.parse(raw));
  } catch {
    return { ...defaultCookiePreferences };
  }
}

export function clearOptionalBrowserStorage(): void {
  const local = storageAvailable();
  if (local) {
    try {
      for (const key of Object.keys(local)) {
        if (key.startsWith('vidyalayaa.theme.')) local.removeItem(key);
      }
    } catch {
      // Ignore storage access errors when browser storage is restricted.
    }
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      for (const key of Object.keys(window.sessionStorage)) {
        if (key.startsWith('vidyalayaa.parent-child:')) window.sessionStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore sessionStorage access errors when restricted.
  }
}

export function saveCookiePreferences(
  next: Pick<CookiePreferences, 'preferences' | 'diagnostics'>,
): CookiePreferences {
  const updated: CookiePreferences = {
    essential: true,
    preferences: Boolean(next.preferences),
    diagnostics: Boolean(next.diagnostics),
    updatedAt: new Date().toISOString(),
  };
  const storage = storageAvailable();
  if (storage) {
    try {
      storage.setItem(COOKIE_PREFERENCES_KEY, JSON.stringify(updated));
    } catch {
      // Preference choice remains active in memory for the current session.
    }
  }
  if (!updated.preferences) clearOptionalBrowserStorage();
  for (const listener of listeners) listener();
  return updated;
}

export function resetCookiePreferences(): CookiePreferences {
  const storage = storageAvailable();
  if (storage) {
    try {
      storage.removeItem(COOKIE_PREFERENCES_KEY);
    } catch {
      // Ignore storage access errors.
    }
  }
  clearOptionalBrowserStorage();
  for (const listener of listeners) listener();
  return { ...defaultCookiePreferences };
}

export function subscribeCookiePreferences(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
