"use client";

import React from "react";

// A layout effect, not `useEffect`: it runs as React puts the component
// on the page and cleans up as React takes it off, so the answer is right
// in every `useEffect` (a child's included) and in a promise that settles
// just after the component is removed.
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * A function that says whether the component is still mounted: check it
 * after an `await`, before acting on the result outside the component.
 * @returns A stable function: `true` while mounted and shown, `false` before, after and while hidden.
 */
export function useIsMounted(): () => boolean {
  const isMounted = React.useRef(false);

  useIsomorphicLayoutEffect(() => {
    isMounted.current = true;

    return () => {
      isMounted.current = false;
    };
  }, []);

  return React.useCallback(() => isMounted.current, []);
}
