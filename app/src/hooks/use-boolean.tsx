"use client";

import React from "react";

interface UseBooleanReturn {
  /** Sets the value to `false`. Stable across renders. */
  setFalse: () => void;
  /** Sets the value to `true`. Stable across renders. */
  setTrue: () => void;
  /** Sets the value directly, or from the current one: `useState`'s setter. */
  setValue: React.Dispatch<React.SetStateAction<boolean>>;
  /** Flips the value. Stable across renders. */
  toggle: () => void;
  /** The current value. */
  value: boolean;
}

/**
 * A boolean in state, with stable functions to set it on, off or flip it.
 * The returned object keeps its identity until the value changes.
 * @param defaultValue - The value it starts with, read on mount only. Must be a boolean: anything else throws.
 */
export function useBoolean(defaultValue = false): UseBooleanReturn {
  // Checked where the state starts, so only the value that is used is
  // validated: later renders ignore the argument, as `useState` does.
  const [value, setValue] = React.useState(() => {
    if (typeof defaultValue !== "boolean") {
      throw new Error("defaultValue must be `true` or `false`");
    }
    return defaultValue;
  });

  const setTrue = React.useCallback(() => {
    setValue(true);
  }, []);

  const setFalse = React.useCallback(() => {
    setValue(false);
  }, []);

  const toggle = React.useCallback(() => {
    setValue((current) => !current);
  }, []);

  return React.useMemo(
    () => ({ setFalse, setTrue, setValue, toggle, value }),
    [setFalse, setTrue, toggle, value]
  );
}

export type { UseBooleanReturn };
