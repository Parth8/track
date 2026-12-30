"use client";

import React from "react";

interface Position {
  /** The element's left edge, from the page's left. With the ref attached. */
  elementPositionX?: number;
  /** The element's top edge, from the page's top. With the ref attached. */
  elementPositionY?: number;
  /** The pointer's distance from the element's left edge. With the ref attached. */
  elementX?: number;
  /** The pointer's distance from the element's top edge. With the ref attached. */
  elementY?: number;
  /** The pointer's distance from the page's left (`pageX`). */
  x: number;
  /** The pointer's distance from the page's top (`pageY`). */
  y: number;
}

/** Whether two positions say the same thing, so a move that changes nothing doesn't render. */
const samePosition = (left: Position, right: Position) =>
  left.x === right.x &&
  left.y === right.y &&
  left.elementX === right.elementX &&
  left.elementY === right.elementY &&
  left.elementPositionX === right.elementPositionX &&
  left.elementPositionY === right.elementPositionY;

/**
 * The pointer's position on the page, and inside an element when its ref
 * is attached. Follows `mousemove` anywhere on the page, at most once per
 * animation frame; starts at 0, 0.
 */
export function useMousePosition<T extends HTMLElement = HTMLDivElement>(): [
  /** Where the pointer is. */
  position: Position,
  /** Attach to an element (a `<div>` unless you name another type) to get positions relative to it too. */
  ref: React.RefObject<T | null>,
] {
  const [state, setState] = React.useState<Position>({
    x: 0,
    y: 0,
  });

  const ref = React.useRef<T>(null);

  React.useEffect(() => {
    let frame = 0;
    let latest: MouseEvent | null = null;

    // Moves arrive faster than the screen draws: keep the last one and
    // read it once per frame.
    const update = () => {
      frame = 0;
      const event = latest;

      if (!event) {
        return;
      }

      const element = ref.current;
      let next: Position = { x: event.pageX, y: event.pageY };

      // The element is measured on every update, so one that renders
      // late, moves or goes away is accounted for.
      if (element?.nodeType === Node.ELEMENT_NODE) {
        const { left, top } = element.getBoundingClientRect();
        const elementPositionX = left + window.scrollX;
        const elementPositionY = top + window.scrollY;

        next = {
          elementPositionX,
          elementPositionY,
          elementX: event.pageX - elementPositionX,
          elementY: event.pageY - elementPositionY,
          x: event.pageX,
          y: event.pageY,
        };
      }

      // Keeping the current object when nothing changed lets React bail out.
      setState((current) => (samePosition(current, next) ? current : next));
    };

    const handleMouseMove = (event: MouseEvent) => {
      latest = event;

      if (!frame) {
        frame = requestAnimationFrame(update);
      }
    };

    document.addEventListener("mousemove", handleMouseMove);

    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  return [state, ref];
}

export type { Position };
