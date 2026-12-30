"use client";

import React from "react";

declare global {
  interface WindowEventMap {
    "session-storage": CustomEvent;
  }
}

interface UseSessionStorageOptions<T> {
  /**
   * Turns the stored string back into a value. `JSON.parse` when left out.
   * The initial value stands in when it throws.
   */
  deserializer?: (value: string) => T;
  /**
   * Reads `sessionStorage` on the first render. `false` shows the initial
   * value until the component has mounted. Safe to hydrate either way: the
   * server's HTML and the browser's first render both show the initial
   * value, and the stored one follows right after.
   * @default true
   */
  initializeWithValue?: boolean;
  /** Turns the value into the stored string. `JSON.stringify` when left out. */
  serializer?: (value: T) => string;
}

/** Dispatched on `window` after a write, so other components in this tab read the key again. */
const EVENT = "session-storage";

const IS_SERVER = typeof window === "undefined";

const useIsomorphicLayoutEffect = IS_SERVER
  ? React.useEffect
  : React.useLayoutEffect;

/** The stored string, or `null` when there's none or storage can't be read. */
const readRaw = (key: string) => {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Every hook re-reads its key after any write: in a frame sharing this
 * tab's storage (`storage`) or in this one (the hook's own event). A key that didn't change reads
 * the same string, and React skips the render.
 */
const subscribe = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
};

/** The server has no storage: it renders the initial value. */
const getServerSnapshot = () => null;

/** The stored string as a value, or the fallback when it can't be read as one. */
const parse = <T,>(
  raw: string | null,
  deserializer: ((value: string) => T) | undefined,
  fallback: T
): T => {
  if (!raw) {
    return fallback;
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
    return fallback;
  }
};

/**
 * State saved in `sessionStorage` under a key: it survives reloads in the
 * same tab and stays in step across components using the same key. Safe
 * to render on the server, which shows the initial value. A full or
 * blocked storage never throws: a write that fails is logged, a read that
 * fails gives the initial value.
 * @param key - The `sessionStorage` key.
 * @param initialValue - The value while nothing is stored (or a function that returns it), read once per key.
 * @param options - How the value is turned into a string and back, and when it's first read.
 */
export function useSessionStorage<T>(
  key: string,
  initialValue: T | (() => T),
  options: UseSessionStorageOptions<T> = {}
): [
  /** The stored value, or the initial value when nothing is stored. */
  value: T,
  /**
   * Stores a value, or one computed from the stored value, like
   * `useState`'s setter, and updates every component reading this key.
   * Keeps its identity while the key does.
   */
  setValue: React.Dispatch<React.SetStateAction<T>>,
  /**
   * Deletes the key from `sessionStorage`, so every component reading it
   * goes back to its initial value. Keeps its identity while the key does.
   */
  removeValue: () => void,
] {
  const { initializeWithValue = true } = options;

  // Read once per key, as `useState` reads its initial value, so an inline
  // `[]` or `() => …` is the same value on every render, and a new key gets
  // the default passed with it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: resolved again only when the key changes, by design.
  const initial = React.useMemo(
    () => (initialValue instanceof Function ? initialValue() : initialValue),
    [key]
  );

  // The latest serializer and deserializer, without making the value or
  // the setter change when an inline one is passed on each render.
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
  const stored = React.useMemo(
    () => parse(raw, latest.current.deserializer, initial),
    [raw, initial]
  );

  const [mounted, setMounted] = React.useState(initializeWithValue);
  React.useEffect(() => {
    setMounted(true);
  }, []);

  const setValue: React.Dispatch<React.SetStateAction<T>> = React.useCallback(
    (value) => {
      if (IS_SERVER) {
        console.warn(
          `Tried setting sessionStorage key "${key}" even though environment is not a client`
        );
        return;
      }

      try {
        // An updater gets what is stored now, so two calls in one handler
        // both count.
        const next =
          value instanceof Function
            ? value(
                parse(
                  window.sessionStorage.getItem(key),
                  latest.current.deserializer,
                  initial
                )
              )
            : value;
        const serializer = latest.current.serializer ?? JSON.stringify;
        window.sessionStorage.setItem(key, serializer(next));
        window.dispatchEvent(new StorageEvent(EVENT, { key }));
      } catch (error) {
        console.warn(`Error setting sessionStorage key "${key}":`, error);
      }
    },
    [initial, key]
  );

  const removeValue = React.useCallback(() => {
    if (IS_SERVER) {
      console.warn(
        `Tried removing sessionStorage key "${key}" even though environment is not a client`
      );
      return;
    }

    try {
      window.sessionStorage.removeItem(key);
      window.dispatchEvent(new StorageEvent(EVENT, { key }));
    } catch (error) {
      console.warn(`Error removing sessionStorage key "${key}":`, error);
    }
  }, [key]);

  return [mounted ? stored : initial, setValue, removeValue];
}

export type { UseSessionStorageOptions };
