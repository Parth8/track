"use client";

import React from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * Runs a function when the component unmounts: the one passed on the last
 * committed render, so it can read fresh props and state.
 * @param fn - Called on unmount, and each time an `<Activity>` hides the component. Anything but a function throws.
 */
export function useUnmount(fn: () => void): void {
  if (typeof fn !== "function") {
    throw new Error("useUnmount expects a function as argument");
  }

  const fnRef = React.useRef(fn);

  // Updated after each commit, not during render, so a render React throws
  // away never leaves its function behind for the unmount to call.
  useIsomorphicLayoutEffect(() => {
    fnRef.current = fn;
  });

  React.useEffect(
    () => () => {
      fnRef.current();
    },
    []
  );
}
