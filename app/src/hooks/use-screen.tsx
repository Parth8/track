"use client";

import React from "react";

interface UseScreenOptions<InitializeWithValue extends boolean | undefined> {
  /**
   * Waits this many milliseconds after the last change before updating,
   * to re-render less while a window is dragged. Updates at once when
   * left out.
   */
  debounceDelay?: number;
  /**
   * Only changes the type: `false` returns `Screen | undefined`, which is
   * what it is on the server and while hydrating. The screen is read the
   * same way either way, and hydration is safe either way.
   * @default true
   */
  initializeWithValue: InitializeWithValue;
}

let lastKey = "";
let lastScreen: Screen | undefined;

// A copy of `window.screen` that stays the same object while nothing in
// it changed, so React skips the render. `orientation` is the browser's
// live object, so its type and angle are compared by value.
const readScreen = (): Screen => {
  const {
    availHeight,
    availWidth,
    colorDepth,
    height,
    orientation,
    pixelDepth,
    width,
  } = window.screen;
  const key = [
    availHeight,
    availWidth,
    colorDepth,
    height,
    pixelDepth,
    width,
    orientation?.type,
    orientation?.angle,
  ].join(" ");

  if (!lastScreen || key !== lastKey) {
    lastKey = key;
    lastScreen = {
      availHeight,
      availWidth,
      colorDepth,
      height,
      orientation,
      pixelDepth,
      width,
    };
  }
  return lastScreen;
};

const readServerScreen = () => undefined;

/**
 * The device's screen (`window.screen`): its size, available size, color
 * depth and orientation, read again on `resize`, on an orientation change,
 * and when the browser reports a change of screen.
 * @param options - Whether updates are debounced, and how the result is typed.
 * @returns A copy of the screen that stays the same object until something in it changes; `undefined` on the server and while hydrating.
 */
export function useScreen(options: UseScreenOptions<false>): Screen | undefined;
export function useScreen(options?: Partial<UseScreenOptions<true>>): Screen;
export function useScreen(
  options: Partial<UseScreenOptions<boolean>> = {}
): Screen | undefined {
  const { debounceDelay } = options;
  // With a delay, the screen this component reads is the one the last
  // settled change left, so a render for another reason in between
  // doesn't show what the delay is still holding back.
  const settled = React.useRef<Screen | null>(null);

  // Keyed on the delay alone, so inline options don't re-subscribe.
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      // A new subscription, or a new delay, starts from the screen as it is.
      settled.current = readScreen();
      const handleChange = () => {
        if (!debounceDelay) {
          onChange();
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          settled.current = readScreen();
          onChange();
        }, debounceDelay);
      };
      const { orientation } = window.screen;
      // Chromium also fires `change` on the screen itself when its
      // properties change. Where the screen isn't an event target, that
      // part is skipped.
      const screenEvents =
        "addEventListener" in window.screen
          ? (window.screen as unknown as EventTarget)
          : undefined;

      window.addEventListener("resize", handleChange);
      orientation?.addEventListener("change", handleChange);
      screenEvents?.addEventListener("change", handleChange);

      return () => {
        window.removeEventListener("resize", handleChange);
        orientation?.removeEventListener("change", handleChange);
        screenEvents?.removeEventListener("change", handleChange);
        // A pending update is dropped on unmount.
        clearTimeout(timer);
      };
    },
    [debounceDelay]
  );

  const getSnapshot = React.useCallback(
    () => (debounceDelay ? (settled.current ?? readScreen()) : readScreen()),
    [debounceDelay]
  );

  // React renders the server's `undefined` while hydrating, then the screen.
  return React.useSyncExternalStore(subscribe, getSnapshot, readServerScreen);
}

export type { UseScreenOptions };
