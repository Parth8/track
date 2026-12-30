"use client";

import React from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/** What is attached now, so a render that changes nothing leaves it alone. */
interface Attached {
  capture: boolean;
  detach: () => void;
  eventName: string;
  once: boolean;
  passive: boolean | undefined;
  signal: AbortSignal | undefined;
  target: EventTarget;
}

/**
 * Adds an event listener to the window, the document or an element, and
 * removes it on unmount. The latest handler is always the one called, so
 * an inline handler doesn't re-add the listener, and options are compared
 * by value, so an inline options object doesn't either.
 * @param eventName - The event to listen for: `"resize"`, `"keydown"`, `"click"`…
 * @param handler - Called with the event, typed for the target and the event's name.
 * @param element - A ref to the element (or the document) to listen on. The window when left out. While the ref is empty nothing is attached, and the first render of this component that finds the element puts the listener on it.
 * @param options - `addEventListener`'s options (`capture`, `passive`, `once`, `signal`), or its `useCapture` boolean.
 */
function useEventListener<K extends keyof WindowEventMap>(
  eventName: K,
  handler: (event: WindowEventMap[K]) => void,
  element?: undefined,
  options?: boolean | AddEventListenerOptions
): void;

function useEventListener<
  K extends keyof HTMLElementEventMap,
  T extends HTMLElement | SVGElement = HTMLDivElement,
>(
  eventName: K,
  handler: (event: HTMLElementEventMap[K]) => void,
  element: React.RefObject<T | null>,
  options?: boolean | AddEventListenerOptions
): void;

function useEventListener<K extends keyof DocumentEventMap>(
  eventName: K,
  handler: (event: DocumentEventMap[K]) => void,
  element: React.RefObject<Document | null>,
  options?: boolean | AddEventListenerOptions
): void;

function useEventListener(
  eventName: string,
  handler: (event: Event) => void,
  element?: React.RefObject<EventTarget | null>,
  options?: boolean | AddEventListenerOptions
) {
  const latestHandler = React.useRef(handler);
  const attached = React.useRef<Attached | null>(null);

  useIsomorphicLayoutEffect(() => {
    latestHandler.current = handler;
  });

  // Compared by value: `{ passive: true }` written inline is the same listener on every render.
  const settings = typeof options === "object" ? options : undefined;
  const capture =
    typeof options === "boolean" ? options : Boolean(settings?.capture);
  const once = Boolean(settings?.once);
  const passive = settings?.passive;
  const signal = settings?.signal;

  // After every render: a ref gives no signal when it fills, so an element
  // that renders later than this hook is picked up on this component's next
  // render, and one that goes away is let go.
  React.useEffect(() => {
    const target = element ? element.current : window;
    const { current } = attached;
    if (
      current?.target === target &&
      current.eventName === eventName &&
      current.capture === capture &&
      current.once === once &&
      current.passive === passive &&
      current.signal === signal
    ) {
      return;
    }
    current?.detach();
    attached.current = null;
    // A ref that is empty attaches nothing, never the window in its place.
    if (!target) {
      return;
    }
    const listener = (event: Event) => {
      latestHandler.current(event);
    };
    target.addEventListener(eventName, listener, {
      capture,
      once,
      passive,
      signal,
    });
    attached.current = {
      capture,
      detach: () => target.removeEventListener(eventName, listener, capture),
      eventName,
      once,
      passive,
      signal,
      target,
    };
  });

  React.useEffect(
    () => () => {
      attached.current?.detach();
      attached.current = null;
    },
    []
  );
}

export { useEventListener };
