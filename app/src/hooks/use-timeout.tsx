"use client";

import React from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * Runs a callback once after a delay (`setTimeout`), cleared on unmount.
 * The latest callback is the one called.
 * @param callback - Called when the delay is up.
 * @param delay - Milliseconds to wait. `null` cancels it; a new delay starts the wait over.
 */
export function useTimeout(callback: () => void, delay: number | null): void {
  const savedCallback = React.useRef(callback);

  // Stored while React commits, before any timer can run, so the timeout
  // never calls the callback of an older render.
  useIsomorphicLayoutEffect(() => {
    savedCallback.current = callback;
  });

  React.useEffect(() => {
    // `null` cancels; so does anything else that isn't a number, from plain JS.
    if (typeof delay !== "number") {
      return;
    }

    const id = setTimeout(() => {
      savedCallback.current();
    }, delay);
    return () => {
      clearTimeout(id);
    };
  }, [delay]);
}
