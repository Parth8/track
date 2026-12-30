"use client";

import React from "react";

interface UseMediaQueryOptions {
  /**
   * The value on the server, and while the page hydrates.
   * @default false
   */
  defaultValue?: boolean;
  /**
   * No longer changes anything: the hook renders `defaultValue` while
   * hydrating and the live answer everywhere else, so it is safe to
   * hydrate either way.
   * @default true
   */
  initializeWithValue?: boolean;
}

/**
 * Whether a CSS media query matches, kept up to date as it changes.
 * @param query - The media query: `"(min-width: 768px)"`, `"(prefers-reduced-motion: reduce)"`…
 * @param options - Its value on the server and while hydrating.
 * @returns `true` while the query matches.
 */
export function useMediaQuery(
  query: string,
  { defaultValue = false }: UseMediaQueryOptions = {}
): boolean {
  // A new query means a new subscription; the same one keeps its listener.
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);
      // Safari 13 and older only have `addListener` on a media query list.
      if (list.addEventListener) {
        list.addEventListener("change", onChange);
        return () => list.removeEventListener("change", onChange);
      }
      list.addListener(onChange);
      return () => list.removeListener(onChange);
    },
    [query]
  );

  // React renders the server snapshot while hydrating and the browser's
  // answer right after, so hydrating never meets markup it didn't expect.
  return React.useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => defaultValue
  );
}

export type { UseMediaQueryOptions };
