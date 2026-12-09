import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COOKIE_PREFERENCES_KEY,
  defaultCookiePreferences,
  normalizeCookiePreferences,
  readCookiePreferences,
  resetCookiePreferences,
  saveCookiePreferences,
  subscribeCookiePreferences,
} from '../../apps/web/src/lib/cookie-preferences';
import { legalRoutes } from '../../apps/web/src/features/legal/LegalLinks';

function makeStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
    // Object.keys(storage) is used by clearOptionalBrowserStorage.
    proxy() {
      return new Proxy(this, {
        ownKeys: () => [...store.keys()],
        getOwnPropertyDescriptor: (_target, prop) =>
          typeof prop === 'string' && store.has(prop)
            ? { enumerable: true, configurable: true, value: store.get(prop) }
            : undefined,
      });
    },
  };
}

describe('cookie preferences', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalizes malformed values back to safe defaults', () => {
    expect(normalizeCookiePreferences(null)).toEqual(defaultCookiePreferences);
    expect(normalizeCookiePreferences({ preferences: 'yes', diagnostics: 0 })).toEqual(
      defaultCookiePreferences,
    );
    expect(
      normalizeCookiePreferences({
        essential: false,
        preferences: false,
        diagnostics: false,
        updatedAt: '2026-12-08T10:00:00.000Z',
      }),
    ).toEqual({
      essential: true,
      preferences: false,
      diagnostics: false,
      updatedAt: '2026-12-08T10:00:00.000Z',
    });
  });

  it('reads defaults when browser storage is unavailable or corrupted', () => {
    expect(readCookiePreferences()).toEqual(defaultCookiePreferences);

    const local = makeStorage({ [COOKIE_PREFERENCES_KEY]: '{invalid-json' });
    vi.stubGlobal('window', { localStorage: local.proxy(), sessionStorage: makeStorage().proxy() });
    expect(readCookiePreferences()).toEqual(defaultCookiePreferences);
  });

  it('clears optional preference keys without touching strictly necessary auth keys', () => {
    const local = makeStorage({
      'sb-project-auth-token': '{"access_token":"tok"}',
      'vidyalayaa.theme.guest': 'dark',
      'vidyalayaa.theme.user-1': 'light',
    });
    const session = makeStorage({
      'vidyalayaa.identity': 'user-1',
      'vidyalayaa.school': 'school-1',
      'vidyalayaa.parent-child:user-1:school-1': 'child-1',
    });
    vi.stubGlobal('window', {
      localStorage: local.proxy(),
      sessionStorage: session.proxy(),
    });

    const listener = vi.fn();
    const unsubscribe = subscribeCookiePreferences(listener);
    const saved = saveCookiePreferences({ preferences: false, diagnostics: false });
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(saved.essential).toBe(true);
    expect(saved.preferences).toBe(false);
    expect(saved.diagnostics).toBe(false);
    expect(saved.updatedAt).toBeTruthy();

    expect(readCookiePreferences()).toEqual(saved);
    expect(local.dump()['sb-project-auth-token']).toBe('{"access_token":"tok"}');
    expect(local.dump()['vidyalayaa.theme.guest']).toBeUndefined();
    expect(local.dump()['vidyalayaa.theme.user-1']).toBeUndefined();

    expect(session.dump()['vidyalayaa.identity']).toBe('user-1');
    expect(session.dump()['vidyalayaa.school']).toBe('school-1');
    expect(session.dump()['vidyalayaa.parent-child:user-1:school-1']).toBeUndefined();

    const reset = resetCookiePreferences();
    expect(reset).toEqual(defaultCookiePreferences);
    expect(local.dump()[COOKIE_PREFERENCES_KEY]).toBeUndefined();
  });

  it('exposes all four required legal and preference routes', () => {
    expect(legalRoutes.map((item) => item.label)).toEqual([
      'Disclaimer',
      'Terms And Conditions',
      'Privacy',
      'Cookie Preferences',
    ]);
  });
});
