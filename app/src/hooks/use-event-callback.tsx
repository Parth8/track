"use client";

import React from "react";

/**
 * A function that never changes identity but always calls the latest
 * `fn`: safe to pass to effects and memoized children without re-running
 * them. It is for code that runs after rendering: during the first render
 * it throws, and on a later render it would run the previous render's `fn`.
 * @param fn - The function to call; `undefined` makes the stable function return `undefined`.
 * @returns A stable function with `fn`'s arguments and result.
 */
export function useEventCallback<Args extends unknown[], R>(
  fn: (...args: Args) => R
): (...args: Args) => R;
export function useEventCallback<Args extends unknown[], R>(
  fn: ((...args: Args) => R) | undefined
): (...args: Args) => R | undefined;
export function useEventCallback<Args extends unknown[], R>(
  fn: ((...args: Args) => R) | undefined
): (...args: Args) => R | undefined {
  const ref = React.useRef<typeof fn>(() => {
    throw new Error("Cannot call an event handler while rendering.");
  });

  // An insertion effect runs before every layout effect of the commit, so
  // a child that calls this from its own `useLayoutEffect`, even on mount,
  // already gets this render's `fn`.
  React.useInsertionEffect(() => {
    ref.current = fn;
  });

  return React.useCallback((...args: Args) => ref.current?.(...args), []);
}
