"use client";

import React from "react";

interface Size {
  /** The element's height in pixels, `undefined` until it's measured and while there's no element. */
  height: number | undefined;
  /** The element's width in pixels, `undefined` until it's measured and while there's no element. */
  width: number | undefined;
}

interface UseResizeObserverOptions<T extends HTMLElement = HTMLElement> {
  /**
   * Which box is measured: the content (inside padding), the border box,
   * or the content in device pixels. Where a browser can't measure device
   * pixels (Safari), they're worked out from the content box and
   * `devicePixelRatio`.
   * @default "content-box"
   */
  box?: "border-box" | "content-box" | "device-pixel-content-box";
  /**
   * Called with each new size instead of updating the returned one, so
   * the component doesn't re-render (the returned size stays `undefined`
   * while it's set).
   */
  onResize?: (size: Size) => void;
  /**
   * A ref to the element to measure. The element can appear after the
   * first render, or change: it's looked for again after each render of
   * the component that calls the hook.
   */
  ref: React.RefObject<T | null>;
}

type Box = NonNullable<UseResizeObserverOptions["box"]>;

/** What one box reports: a list, or one size in old Firefox. */
type ReportedBox = readonly ResizeObserverSize[] | ResizeObserverSize;

const initialSize: Size = {
  height: undefined,
  width: undefined,
};

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

function firstSize(reported: ReportedBox | undefined): Size | undefined {
  if (!reported) {
    return;
  }
  const size = Array.isArray(reported)
    ? (reported as readonly ResizeObserverSize[])[0]
    : (reported as ResizeObserverSize);
  if (!size) {
    return;
  }
  return { height: size.blockSize, width: size.inlineSize };
}

function measure(entry: ResizeObserverEntry, box: Box): Size {
  if (box === "border-box") {
    return (
      firstSize(entry.borderBoxSize as ReportedBox | undefined) ?? initialSize
    );
  }

  // Browsers older than the box lists only have `contentRect`.
  const content = firstSize(
    entry.contentBoxSize as ReportedBox | undefined
  ) ?? { height: entry.contentRect.height, width: entry.contentRect.width };
  if (box === "content-box") {
    return content;
  }

  const devicePixels = firstSize(
    entry.devicePixelContentBoxSize as ReportedBox | undefined
  );
  if (devicePixels) {
    return devicePixels;
  }
  const ratio = window.devicePixelRatio;
  return {
    height: Math.round((content.height ?? 0) * ratio),
    width: Math.round((content.width ?? 0) * ratio),
  };
}

/**
 * An element's size, measured by a `ResizeObserver` and updated when it
 * changes (and only then).
 * @param options - The element's ref, the box to measure, and an optional callback.
 * @returns The size, the same object until it changes.
 */
export function useResizeObserver<T extends HTMLElement = HTMLElement>(
  options: UseResizeObserverOptions<T>
): Size {
  const { box = "content-box", onResize, ref } = options;
  const [size, setSize] = React.useState<Size>(initialSize);

  const latestOnResize = React.useRef(onResize);
  useIsomorphicLayoutEffect(() => {
    latestOnResize.current = onResize;
  });

  const observer = React.useRef<ResizeObserver | null>(null);
  const attached = React.useRef<{
    box: Box;
    element: T;
    withCallback: boolean;
  } | null>(null);
  const withCallback = onResize !== undefined;

  // A ref gives no signal when it fills or changes, so look at it after
  // every render and observe again only when the element, the box, or
  // whether there's a callback changed. A new observer reports the current
  // size at once, so the returned size is right again when `onResize` goes.
  React.useEffect(() => {
    const element = ref.current;
    const { current: last } = attached;
    const unchanged = last
      ? last.element === element &&
        last.box === box &&
        last.withCallback === withCallback
      : element === null;
    if (unchanged) {
      return;
    }

    observer.current?.disconnect();
    observer.current = null;
    attached.current = null;
    if (!element) {
      setSize(initialSize);
      return;
    }
    attached.current = { box, element, withCallback };
    if (typeof ResizeObserver === "undefined") {
      return;
    }

    let previous = initialSize;
    const next = new ResizeObserver(([entry]) => {
      if (!entry) {
        return;
      }
      const measured = measure(entry, box);
      if (
        measured.width === previous.width &&
        measured.height === previous.height
      ) {
        return;
      }
      previous = measured;
      if (latestOnResize.current) {
        latestOnResize.current(measured);
        return;
      }
      setSize((shown) =>
        shown.width === measured.width && shown.height === measured.height
          ? shown
          : measured
      );
    });
    try {
      next.observe(element, { box });
    } catch {
      // Safari has no device-pixel box: `measure` scales the content box.
      next.observe(element);
    }
    observer.current = next;
  });

  React.useEffect(
    () => () => {
      observer.current?.disconnect();
      observer.current = null;
      attached.current = null;
    },
    []
  );

  return onResize ? initialSize : size;
}

export type { Size, UseResizeObserverOptions };
