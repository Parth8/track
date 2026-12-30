"use client";

import React from "react";

const COLOR_SCHEME_QUERY = "(prefers-color-scheme: dark)";
const LOCAL_STORAGE_KEY = "usehooks-ts-dark-mode";

/** Dispatched on `window` after a write, so other components in this tab read the key again. */
const EVENT = "local-storage";

interface DarkModeOptions {
  /**
   * Adds the `dark` class to `<html>` while dark mode is on, and removes it
   * when it's off.
   * @default true
   */
  applyDarkClass?: boolean;
  /**
   * The value on the server and while the page hydrates.
   * @default false
   */
  defaultValue?: boolean;
  /**
   * Reads the saved choice and the system's preference on the first render.
   * `false` shows `defaultValue` until the component has mounted. Safe to
   * hydrate either way: while hydrating it shows `defaultValue`, as the
   * server did, and the real value follows right after.
   * @default true
   */
  initializeWithValue?: boolean;
  /**
   * The `localStorage` key the choice is saved under. Nothing is written
   * until the reader makes a choice.
   * @default "usehooks-ts-dark-mode"
   */
  localStorageKey?: string;
}

interface DarkModeReturn {
  /** Turns dark mode off and saves the choice. Keeps its identity while the key does. */
  disable: () => void;
  /** Turns dark mode on and saves the choice. Keeps its identity while the key does. */
  enable: () => void;
  /**
   * Whether dark mode is on: the saved choice, else the system's
   * `prefers-color-scheme`, which it follows until a choice is saved.
   * `defaultValue` on the server and while the page hydrates.
   */
  isDarkMode: boolean;
  /** Turns dark mode on or off and saves the choice. Keeps its identity while the key does. */
  set: (value: boolean) => void;
  /** Flips dark mode and saves the choice. Keeps its identity while the key does. */
  toggle: () => void;
}

/**
 * Choices that storage refused (blocked or full), so a toggle still works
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

/** A saved `true` or `false`, or `null` for no choice or anything else. */
const parseChoice = (raw: string | null) => {
  if (raw === null) {
    return null;
  }
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === "boolean" ? value : null;
  } catch {
    return null;
  }
};

const writeChoice = (key: string, value: boolean) => {
  const raw = JSON.stringify(value);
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

/** The server has no storage: it renders `defaultValue`. */
const getServerRaw = () => null;

const subscribeNothing = () => () => undefined;

/**
 * Dark mode as state: it follows the system's preference until the reader
 * picks, then keeps the choice in `localStorage`, and applies it as the
 * `dark` class. Every component using the same key, in every tab, shows
 * the same value.
 * @param options - Its key, its value on the server and whether it sets the class.
 */
export function useDarkMode(options: DarkModeOptions = {}): DarkModeReturn {
  const {
    applyDarkClass = true,
    defaultValue = false,
    initializeWithValue = true,
    localStorageKey = LOCAL_STORAGE_KEY,
  } = options;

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
    () => defaultValue
  );

  // `false` while hydrating, when the values above are the server's.
  const hydrated = React.useSyncExternalStore<boolean>(
    subscribeNothing,
    () => true,
    () => false
  );
  // `initializeWithValue: false` waits for this; by default there's
  // nothing to wait for and no extra render.
  const [mounted, setMounted] = React.useState(initializeWithValue);
  React.useEffect(() => {
    if (!mounted) {
      setMounted(true);
    }
  }, [mounted]);

  const choice = parseChoice(raw);
  const isDarkMode = mounted ? (choice ?? systemIsDark) : defaultValue;

  // Only the real value touches the class: a stand-in from the server or
  // `defaultValue` would undo what a no-flash script in `<head>` set.
  const settled = hydrated && mounted;
  React.useEffect(() => {
    if (applyDarkClass && settled) {
      document.documentElement.classList.toggle("dark", isDarkMode);
    }
  }, [applyDarkClass, isDarkMode, settled]);

  const set = React.useCallback(
    (value: boolean) => writeChoice(localStorageKey, value),
    [localStorageKey]
  );
  const enable = React.useCallback(() => set(true), [set]);
  const disable = React.useCallback(() => set(false), [set]);

  // Flips what is saved or shown now, not what this component last
  // rendered, so two toggles in one handler cancel out.
  const toggle = React.useCallback(() => {
    const current = parseChoice(readRaw(localStorageKey)) ?? readSystem();
    writeChoice(localStorageKey, !current);
  }, [localStorageKey]);

  return React.useMemo(
    () => ({ disable, enable, isDarkMode, set, toggle }),
    [disable, enable, isDarkMode, set, toggle]
  );
}

export type { DarkModeOptions, DarkModeReturn };
