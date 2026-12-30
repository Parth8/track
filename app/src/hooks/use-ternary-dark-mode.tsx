"use client";

import React from "react";

const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)";
const LOCAL_STORAGE_KEY = "use-ternary-dark-mode";
const MODES = ["light", "system", "dark"] as const;

/** Dispatched on `window` after a write, so other components in this tab read the key again. */
const EVENT = "local-storage";

type TernaryDarkMode = "system" | "dark" | "light";

interface TernaryDarkModeOptions {
  /**
   * The mode while nothing is saved: `"system"` follows the system's
   * `prefers-color-scheme`.
   * @default "system"
   */
  defaultValue?: TernaryDarkMode;
  /**
   * Reads the saved mode and the system's preference on the first render.
   * `false` shows `defaultValue` and a light system until the component
   * has mounted. Safe to hydrate either way: while hydrating it shows them,
   * as the server did, and the real mode follows right after.
   * @default true
   */
  initializeWithValue?: boolean;
  /**
   * The `localStorage` key the mode is saved under. Nothing is written
   * until the reader picks a mode.
   * @default "use-ternary-dark-mode"
   */
  localStorageKey?: string;
}

interface TernaryDarkModeReturn {
  /** Whether it's dark: the mode is `"dark"`, or `"system"` with a dark system. */
  isDarkMode: boolean;
  /**
   * Sets the mode and saves it, or one computed from the saved mode, like
   * `useState`'s setter. Keeps its identity while the key and
   * `defaultValue` do.
   */
  setTernaryDarkMode: React.Dispatch<React.SetStateAction<TernaryDarkMode>>;
  /** The mode: `"light"`, `"dark"` or `"system"`. */
  ternaryDarkMode: TernaryDarkMode;
  /**
   * Moves to the next mode and saves it: light, then system, then dark,
   * then light. Keeps its identity while the key and `defaultValue` do.
   */
  toggleTernaryDarkMode: () => void;
}

/**
 * Modes that storage refused (blocked or full), so the switch still works
 * for as long as the page is open.
 */
const unsaved = new Map<string, string>();

/** The saved string, or `null` when there's none. */
const readRaw = (key: string) => {
  const refused = unsaved.get(key);
  if (refused !== undefined) {
    return refused;
  }
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** A saved mode, or `null` for none or anything that isn't one of the three. */
const parseMode = (raw: string | null): TernaryDarkMode | null => {
  if (raw === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw);
    return MODES.find((mode) => mode === value) ?? null;
  } catch {
    return null;
  }
};

const writeMode = (key: string, mode: TernaryDarkMode) => {
  const raw = JSON.stringify(mode);
  try {
    window.localStorage.setItem(key, raw);
    unsaved.delete(key);
  } catch (error) {
    unsaved.set(key, raw);
    console.warn(`Error setting localStorage key "${key}":`, error);
  }
  window.dispatchEvent(new StorageEvent(EVENT, { key }));
};

/**
 * Every hook re-reads its key after any write: in another tab (`storage`)
 * or in this one (the event above). A key that didn't change reads the
 * same string, and React skips the render.
 */
const subscribeStorage = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener(EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(EVENT, onChange);
  };
};

/**
 * Listens for the system's color scheme to change. Safari 13 and older
 * only have `addListener` on a media query list.
 */
const subscribeSystem = (onChange: () => void) => {
  const list = window.matchMedia(COLOR_SCHEME_QUERY);
  if (list.addEventListener) {
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  }
  list.addListener(onChange);
  return () => list.removeListener(onChange);
};

const readSystem = () => window.matchMedia(COLOR_SCHEME_QUERY).matches;

/** The server has no storage and no screen: it renders `defaultValue` and a light system. */
const getServerRaw = () => null;
const getServerSystem = () => false;

/**
 * Dark mode with three choices, light, dark or system (follow the OS),
 * saved to `localStorage`. Every component using the same key, in every
 * tab, shows the same mode. It doesn't touch the page: apply `isDarkMode`
 * yourself.
 * @param options - The mode while nothing is saved, and the storage key.
 */
export function useTernaryDarkMode({
  defaultValue = "system",
  initializeWithValue = true,
  localStorageKey = LOCAL_STORAGE_KEY,
}: TernaryDarkModeOptions = {}): TernaryDarkModeReturn {
  const getRaw = React.useCallback(
    () => readRaw(localStorageKey),
    [localStorageKey]
  );
  const raw = React.useSyncExternalStore(
    subscribeStorage,
    getRaw,
    getServerRaw
  );
  const systemIsDark = React.useSyncExternalStore(
    subscribeSystem,
    readSystem,
    getServerSystem
  );

  // `initializeWithValue: false` waits for this; by default there's
  // nothing to wait for and no extra render.
  const [mounted, setMounted] = React.useState(initializeWithValue);
  React.useEffect(() => {
    if (!mounted) {
      setMounted(true);
    }
  }, [mounted]);

  const mode = mounted ? (parseMode(raw) ?? defaultValue) : defaultValue;
  const isDarkMode =
    mode === "dark" || (mode === "system" && mounted && systemIsDark);

  // An updater gets the mode saved now, not the one this component last
  // rendered, so two calls in one handler both count.
  const setTernaryDarkMode: React.Dispatch<
    React.SetStateAction<TernaryDarkMode>
  > = React.useCallback(
    (value) => {
      const next =
        typeof value === "function"
          ? value(parseMode(readRaw(localStorageKey)) ?? defaultValue)
          : value;
      writeMode(localStorageKey, next);
    },
    [defaultValue, localStorageKey]
  );

  const toggleTernaryDarkMode = React.useCallback(() => {
    setTernaryDarkMode(
      (current) => MODES[(MODES.indexOf(current) + 1) % MODES.length]
    );
  }, [setTernaryDarkMode]);

  return {
    isDarkMode,
    setTernaryDarkMode,
    ternaryDarkMode: mode,
    toggleTernaryDarkMode,
  };
}

export type { TernaryDarkMode, TernaryDarkModeOptions, TernaryDarkModeReturn };
