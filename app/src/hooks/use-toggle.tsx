"use client";

import React from "react";

type UseToggleReturn = [
  /** The current value. */
  value: boolean,
  /** Flips the value. Stable across renders. */
  toggle: () => void,
  /** Sets the value directly, or from the current one: `useState`'s setter. */
  setValue: React.Dispatch<React.SetStateAction<boolean>>,
];

/**
 * A boolean in state, returned as a tuple with a stable toggle.
 * The tuple keeps its identity until the value changes.
 * @param defaultValue - The value it starts with, read on mount only. Must be a boolean: anything else throws.
 */
export function useToggle(defaultValue = false): UseToggleReturn {
  // Checked where the state starts, so only the value that is used is
  // validated: later renders ignore the argument, as `useState` does.
  const [value, setValue] = React.useState(() => {
    if (typeof defaultValue !== "boolean") {
      throw new Error("defaultValue must be `true` or `false`");
    }
    return defaultValue;
  });

  const toggle = React.useCallback(() => {
    setValue((current) => !current);
  }, []);

  return React.useMemo<UseToggleReturn>(
    () => [value, toggle, setValue],
    [toggle, value]
  );
}

export type { UseToggleReturn };
