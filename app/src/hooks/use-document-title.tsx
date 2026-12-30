"use client";

import React from "react";

// A layout effect in the browser; on the server neither runs.
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

interface UseDocumentTitleOptions {
  /**
   * Puts back the title this component replaced when it unmounts, unless
   * something else has set the title since. `false` by default: the last
   * title stays.
   */
  restoreOnUnmount?: boolean;
}

/**
 * Sets the page's title (`document.title`) and keeps it in step with the
 * value. It leaves its last title in place on unmount unless
 * `restoreOnUnmount` is set.
 * @param title - The title to show.
 * @param options - Whether to put the previous title back on unmount.
 */
export function useDocumentTitle(
  title: string,
  options: UseDocumentTitleOptions = {}
): void {
  const { restoreOnUnmount = false } = options;

  // Read when the component unmounts, so the option can change without
  // re-running the effects below.
  const restore = React.useRef(restoreOnUnmount);
  useIsomorphicLayoutEffect(() => {
    restore.current = restoreOnUnmount;
  });

  // The title this component last wrote, as the browser reads it back
  // (it trims and collapses spaces), and the title it replaced. When
  // something else set the title in between, that one is the title to
  // put back.
  const written = React.useRef<string | null>(null);
  const replaced = React.useRef("");

  React.useEffect(() => {
    if (document.title !== written.current) {
      replaced.current = document.title;
    }
    document.title = title;
    written.current = document.title;
  }, [title]);

  React.useEffect(
    () => () => {
      // Only while the tab still shows this component's title: a title
      // set since by another component or by the router stays.
      if (restore.current && document.title === written.current) {
        document.title = replaced.current;
      }
    },
    []
  );
}

export type { UseDocumentTitleOptions };
