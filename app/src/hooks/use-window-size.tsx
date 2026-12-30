"use client";

import React from "react";

interface WindowSize<T extends number | undefined = number | undefined> {
  /** The viewport's height (`innerHeight`); `undefined` on the server and while hydrating. */
  height: T;
  /** The viewport's width (`innerWidth`); `undefined` on the server and while hydrating. */
  width: T;
}

interface UseWindowSizeOptions<
  InitializeWithValue extends boolean | undefined,
> {
  /**
   * Waits this many milliseconds after the last `resize` before updating,
   * to re-render less while a window is dragged. Updates at once when
   * left out.
   */
  debounceDelay?: number;
  /**
   * Only changes the type: `false` types the size as `number | undefined`,
   * which it is on the server and while hydrating. The size is read the
   * same way either way, and hydration is safe either way.
   * @default true
   */
  initializeWithValue: InitializeWithValue;
}

const SERVER_SIZE: WindowSize = { height: undefined, width: undefined };

let lastSize: WindowSize<number> | undefined;

// The same object while the size is the same, so a `resize` that changes
// nothing doesn't re-render.
const readSize = (): WindowSize<number> => {
  const height = window.innerHeight;
  const width = window.innerWidth;
  if (!lastSize || lastSize.height !== height || lastSize.width !== width) {
    lastSize = { height, width };
  }
  return lastSize;
};

const readServerSize = () => SERVER_SIZE;

/**
 * The viewport's size, kept up to date on `resize`. It stays the same
 * object until the size changes.
 * @param options - Whether updates are debounced, and how the size is typed.
 */
// With `initializeWithValue: false`, typed as possibly `undefined`.
export function useWindowSize(options: UseWindowSizeOptions<false>): WindowSize;
// Otherwise typed as numbers, which they are once the page has hydrated.
export function useWindowSize(
  options?: Partial<UseWindowSizeOptions<true>>
): WindowSize<number>;
export function useWindowSize(
  options: Partial<UseWindowSizeOptions<boolean>> = {}
): WindowSize | WindowSize<number> {
  const { debounceDelay } = options;
  // With a delay, the size this component reads is the one the last
  // settled `resize` left, so a render for another reason mid-drag doesn't
  // show a size the delay is still holding back.
  const settled = React.useRef<WindowSize<number> | null>(null);

  // Keyed on the delay alone, so inline options don't re-subscribe.
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      // A new subscription, or a new delay, starts from the size as it is.
      settled.current = readSize();
      const handleResize = () => {
        if (!debounceDelay) {
          onChange();
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          settled.current = readSize();
          onChange();
        }, debounceDelay);
      };

      window.addEventListener("resize", handleResize);

      return () => {
        window.removeEventListener("resize", handleResize);
        // A pending update is dropped on unmount.
        clearTimeout(timer);
      };
    },
    [debounceDelay]
  );

  const getSnapshot = React.useCallback(
    () => (debounceDelay ? (settled.current ?? readSize()) : readSize()),
    [debounceDelay]
  );

  // React renders the server's `undefined` while hydrating, then the size.
  return React.useSyncExternalStore(subscribe, getSnapshot, readServerSize);
}

export type { UseWindowSizeOptions, WindowSize };
