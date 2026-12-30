"use client";

import React from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * Calls a handler on every click anywhere in the document. The listener is
 * added once; the latest handler is always the one called. The click that
 * was already under way when the listener went on isn't counted.
 * @param handler - Called with the click's `MouseEvent`.
 */
export function useClickAnyWhere(handler: (event: MouseEvent) => void): void {
  const latest = React.useRef(handler);

  useIsomorphicLayoutEffect(() => {
    latest.current = handler;
  });

  React.useEffect(() => {
    // A click that was already under way when the listener went on is the
    // one that rendered this component: a menu opened by a click would
    // otherwise close in that same click.
    const attachedAt = performance.now();

    const listener = (event: MouseEvent) => {
      if (event.timeStamp >= attachedAt) {
        latest.current(event);
      }
    };

    document.addEventListener("click", listener);

    return () => {
      document.removeEventListener("click", listener);
    };
  }, []);
}
