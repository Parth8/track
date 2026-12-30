"use client";

import React from "react";

interface State {
  entry?: IntersectionObserverEntry;
  isIntersecting: boolean;
}

interface UseIntersectionObserverOptions {
  /**
   * Stops observing once the element is first in view, so it stays `true`:
   * for an animation that plays once, or content that loads once.
   * @default false
   */
  freezeOnceVisible?: boolean;
  /**
   * The value before the first observation, while no element is attached,
   * and on the server.
   * @default false
   */
  initialIsIntersecting?: boolean;
  /** Called on every change, with whether it's in view and the entry. */
  onChange?: (
    isIntersecting: boolean,
    entry: IntersectionObserverEntry
  ) => void;
  /**
   * The element (or document) it's in view of. The viewport when `null`.
   * @default null
   */
  root?: Document | Element | null;
  /**
   * Grows or shrinks the root's box before checking, in CSS margin syntax:
   * `"200px"` counts it in view 200px early.
   * @default "0%"
   */
  rootMargin?: string;
  /**
   * How much of the element must show to count: 0 is any of it, 1 all of
   * it. An array reports at each.
   * @default 0
   */
  threshold?: number | number[];
}

type IntersectionReturn = [
  /** Pass to the element's `ref`: a callback ref, so it can change. */
  ref: (node?: Element | null) => void,
  /** Whether the element is in view, past the threshold. */
  isIntersecting: boolean,
  /** The latest observation, `undefined` before the first. */
  entry: IntersectionObserverEntry | undefined,
] & {
  /** The latest observation, `undefined` before the first. */
  entry?: IntersectionObserverEntry;
  /** Whether the element is in view, past the threshold. */
  isIntersecting: boolean;
  /** Pass to the element's `ref`: a callback ref, so it can change. */
  ref: (node?: Element | null) => void;
};

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * Whether an element is in view (the Intersection Observer API). The
 * result reads as a tuple (`[ref, isIntersecting, entry]`) or as an object
 * (`{ ref, isIntersecting, entry }`), and stays the same until one of them
 * changes.
 * @param options - What counts as in view, and whether to stop once it is.
 */
export function useIntersectionObserver({
  freezeOnceVisible = false,
  initialIsIntersecting = false,
  onChange,
  root = null,
  rootMargin = "0%",
  threshold = 0,
}: UseIntersectionObserverOptions = {}): IntersectionReturn {
  const [element, setElement] = React.useState<Element | null>(null);
  const [state, setState] = React.useState<State>({
    entry: undefined,
    isIntersecting: false,
  });

  const latestOnChange = React.useRef(onChange);
  useIsomorphicLayoutEffect(() => {
    latestOnChange.current = onChange;
  });

  // Frozen on the same flag the hook returns, so a threshold is respected.
  const frozen = freezeOnceVisible && state.isIntersecting;
  // An array written inline is new on every render: compare its contents.
  const thresholdKey = JSON.stringify(threshold);

  React.useEffect(() => {
    if (!element || frozen || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const isIntersecting =
            entry.isIntersecting &&
            observer.thresholds.some(
              (ratio) => entry.intersectionRatio >= ratio
            );

          setState({ entry, isIntersecting });
          latestOnChange.current?.(isIntersecting, entry);

          if (isIntersecting && freezeOnceVisible) {
            // Stop now, before another report can arrive ahead of the render.
            observer.disconnect();
            return;
          }
        }
      },
      {
        root,
        rootMargin,
        threshold: JSON.parse(thresholdKey) as number | number[],
      }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [element, freezeOnceVisible, frozen, root, rootMargin, thresholdKey]);

  // A report counts for the element it was about: with no element, or a
  // new one not yet observed, it's the initial value again.
  const reported = state.entry !== undefined && state.entry.target === element;
  const isIntersecting =
    frozen || (reported ? state.isIntersecting : initialIsIntersecting);
  const entry = frozen || reported ? state.entry : undefined;

  return React.useMemo(() => {
    const ref = setElement as (node?: Element | null) => void;
    const result = [ref, isIntersecting, entry] as IntersectionReturn;
    result.ref = ref;
    result.isIntersecting = isIntersecting;
    result.entry = entry;
    return result;
  }, [entry, isIntersecting]);
}

export type { IntersectionReturn, UseIntersectionObserverOptions };
