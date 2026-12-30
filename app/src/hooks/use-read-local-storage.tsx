"use client";

import React from "react";

interface UseReadLocalStorageOptions<
  T,
  InitializeWithValue extends boolean | undefined,
> {
  /**
   * Turns the stored string back into a value. `JSON.parse` when left out.
   * `null` stands in when it throws.
   */
  deserializer?: (value: string) => T;
  /**
   * Reads `localStorage` on the first render. `false` returns `undefined`
   * until the component has mounted. Safe to hydrate either way: the
   * server's HTML and the browser's first render agree, and the stored
   * value follows right after.
   * @default true
   */
  initializeWithValue: InitializeWithValue;
}

/** Dispatched on `window` by `useLocalStorage` after a write in this tab. */
const EVENT = "local-storage";

const IS_SERVER = typeof window === "undefined";

const useIsomorphicLayoutEffect = IS_SERVER
  ? React.useEffect
  : React.useLayoutEffect;

/** The stored string, or `null` when there's none or storage can't be read. */
const readRaw = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Re-reads the key after any write: in another tab (`storage`) or in this
 * one (`useLocalStorage`'s event). A key that didn't change reads the same
 * string, and React skips the render.
 */
const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
};

/** The server has no storage: it reads nothing. */
const getServerSnapshot = () => null;

/** The stored string as a value, or `null` when there's none or it can't be read as one. */
const parse = <T,>(
  raw: string | null,
  deserializer: ((value: string) => T) | undefined
): T | null => {
  if (!raw) {
    return null;
  }
  try {
    if (deserializer) {
      return deserializer(raw);
    }
    // `JSON.stringify(undefined)` is stored as the text "undefined".
    return raw === "undefined"
      ? (undefined as unknown as T)
      : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
};

/**
 * Reads a `localStorage` key without writing it, kept up to date when
 * `useLocalStorage` (in any component) or another tab changes it. Safe to
 * render on the server, which reads nothing and returns `null`.
 * @param key - The `localStorage` key.
 * @param options - How the stored string is read, and when it's first read.
 * @returns The value; `null` when the key is missing or can't be parsed; `undefined` until mounted when `initializeWithValue` is `false`.
 */
export function useReadLocalStorage<T>(
  key: string,
  options: UseReadLocalStorageOptions<T, false>
): T | null | undefined;
export function useReadLocalStorage<T>(
  key: string,
  options?: Partial<UseReadLocalStorageOptions<T, true>>
): T | null;
export function useReadLocalStorage<T>(
  key: string,
  options?: Partial<UseReadLocalStorageOptions<T, boolean>>
): T | null | undefined;
export function useReadLocalStorage<T>(
  key: string,
  options: Partial<UseReadLocalStorageOptions<T, boolean>> = {}
): T | null | undefined {
  const { initializeWithValue = true } = options;

  // The latest deserializer, without re-reading the value when an inline
  // one is passed on each render.
  const latest = React.useRef(options);
  useIsomorphicLayoutEffect(() => {
    latest.current = options;
  });

  const getSnapshot = React.useCallback(() => readRaw(key), [key]);
  const raw = React.useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  // Parsed once per stored string: an object stays the same object until
  // the string changes.
  const value = React.useMemo(
    () => parse(raw, latest.current.deserializer),
    [raw]
  );

  const [mounted, setMounted] = React.useState(initializeWithValue);
  React.useEffect(() => {
    setMounted(true);
  }, []);

  return mounted ? value : undefined;
}

export type { UseReadLocalStorageOptions };
