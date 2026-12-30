"use client";

import React from "react";

interface UseCounterReturn {
  /** The current count. */
  count: number;
  /** Subtracts 1. Stable across renders. */
  decrement: () => void;
  /** Adds 1. Stable across renders. */
  increment: () => void;
  /** Puts the count back to `initialValue` (or 0). */
  reset: () => void;
  /** Sets the count directly, or from the current one: `useState`'s setter. */
  setCount: React.Dispatch<React.SetStateAction<number>>;
}

/**
 * A number in state, with functions to step it up and down and reset it.
 * The returned object changes only when the count or `initialValue` does.
 * @param initialValue - The count it starts with, and resets to. 0 when left out.
 */
export function useCounter(initialValue?: number): UseCounterReturn {
  const [count, setCount] = React.useState(initialValue ?? 0);

  const increment = React.useCallback(() => {
    setCount((current) => current + 1);
  }, []);

  const decrement = React.useCallback(() => {
    setCount((current) => current - 1);
  }, []);

  const reset = React.useCallback(() => {
    setCount(initialValue ?? 0);
  }, [initialValue]);

  return React.useMemo(
    () => ({ count, decrement, increment, reset, setCount }),
    [count, decrement, increment, reset]
  );
}

export type { UseCounterReturn };
