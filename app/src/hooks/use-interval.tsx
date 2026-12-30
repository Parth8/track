"use client";

import React from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * Runs a callback on an interval (`setInterval`), cleared on unmount. The
 * latest callback is always the one called, so it can read fresh state.
 * @param callback - Called on every tick.
 * @param delay - Milliseconds between ticks. `null` pauses it (`0` doesn't); a new delay restarts the interval.
 */
export function useInterval(callback: () => void, delay: number | null): void {
  const savedCallback = React.useRef(callback);

  // Stored while React commits, before any timer can run, so a tick never
  // calls the callback of an older render.
  useIsomorphicLayoutEffect(() => {
    savedCallback.current = callback;
  });

  React.useEffect(() => {
    // `null` pauses; so does anything else that isn't a number, from plain JS.
    if (typeof delay !== "number") {
      return;
    }

    const id = setInterval(() => {
      savedCallback.current();
    }, delay);
    return () => {
      clearInterval(id);
    };
  }, [delay]);
}
