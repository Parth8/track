"use client";

import React from "react";

type EventType =
  | "mousedown"
  | "mouseup"
  | "touchstart"
  | "touchend"
  | "focusin"
  | "focusout";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * Calls a handler when a press (or focus) lands outside an element, or
 * outside every one of several: to close a popover or a menu. Presses on
 * nodes that left the page meanwhile are ignored, and so is the press that
 * was already under way when the listener went on.
 * @param ref - A ref to the element, or an array of refs: inside any of them doesn't count. Empty refs are skipped, and while none is attached nothing fires.
 * @param handler - Called with the event that landed outside.
 * @param eventType - The document event that counts as a press.
 * @param eventListenerOptions - Options for the document listener (`capture`, `passive`…), compared by value. With `once`, the first press that lands outside is the one that counts.
 */
export function useOnClickOutside<T extends Element = Element>(
  ref: React.RefObject<T | null> | readonly React.RefObject<Element | null>[],
  handler: (event: MouseEvent | TouchEvent | FocusEvent) => void,
  eventType: EventType = "mousedown",
  eventListenerOptions: AddEventListenerOptions = {}
): void {
  // Read when a press arrives, so an inline handler or array of refs
  // doesn't re-add the listener.
  const latest = React.useRef({ handler, ref });

  useIsomorphicLayoutEffect(() => {
    latest.current = { handler, ref };
  });

  const { capture, once, passive, signal } = eventListenerOptions;

  React.useEffect(() => {
    // A press that was already under way when the listener went on is the
    // one that rendered this component (a menu opened on mousedown): it
    // would otherwise close the menu it just opened.
    const attachedAt = performance.now();
    // `once` is applied here, not by the browser, so a press inside (or the
    // one under way) doesn't use it up.
    const options = { capture, passive, signal };

    const listener = (event: Event) => {
      const { target } = event;

      if (
        event.timeStamp < attachedAt ||
        !(target instanceof Node && target.isConnected)
      ) {
        return;
      }

      const current = latest.current.ref;
      const elements = ("current" in current ? [current] : current)
        .map((item) => item.current)
        .filter((element) => element !== null);

      if (elements.length === 0) {
        return;
      }

      // The event's path, unlike `contains`, also crosses shadow roots.
      const path = event.composedPath();

      if (!elements.some((element) => path.includes(element))) {
        latest.current.handler(event as MouseEvent | TouchEvent | FocusEvent);
        if (once) {
          document.removeEventListener(eventType, listener, options);
        }
      }
    };

    document.addEventListener(eventType, listener, options);

    return () => {
      document.removeEventListener(eventType, listener, options);
    };
  }, [capture, eventType, once, passive, signal]);
}

export type { EventType };
