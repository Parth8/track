"use client";

import React from "react";

/**
 * `useLayoutEffect` in the browser and `useEffect` on the server, where a
 * layout effect can't run (React 18 and earlier warn about it there in
 * development).
 * Takes the same arguments.
 * @param effect - Runs after the DOM updates, before the browser paints; may return a cleanup.
 * @param deps - Re-runs the effect when one of these changes. Every render when left out.
 */
export const useIsomorphicLayoutEffect: (
  effect: React.EffectCallback,
  deps?: React.DependencyList
) => void =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;
