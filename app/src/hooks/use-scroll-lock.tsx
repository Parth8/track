"use client";

import React from "react";

interface UseScrollLockOptions {
  /**
   * Holds the lock while it's true: from the moment the component mounts
   * (or this turns true) until it unmounts (or this turns false). For a
   * modal that locks while it's open.
   * @default true
   */
  autoLock?: boolean;
  /**
   * The element to lock: an element, a ref to one (locked once it's
   * attached), or a CSS selector. The page when left out: `document.body`,
   * or `<html>` when it has an overflow of its own. A selector that
   * matches nothing, or `null`, locks nothing.
   */
  lockTarget?:
    | HTMLElement
    | React.RefObject<HTMLElement | null>
    | string
    | null;
  /**
   * Pads the element by its scrollbar's width while locked, so the content
   * doesn't shift sideways when the scrollbar goes.
   * @default true
   */
  widthReflow?: boolean;
}

interface UseScrollLockReturn {
  /** Whether this hook holds a lock. */
  isLocked: boolean;
  /** Locks scrolling (`overflow: hidden`). Calling it again while locked does nothing. */
  lock: () => void;
  /** Lets go of this hook's lock. The element's own styles come back when no lock holds it. */
  unlock: () => void;
}

/** A locked element: how many hooks hold it, and its inline styles from before. */
interface Held {
  count: number;
  overflow: string;
  paddingRight: string;
}

/** Locks are counted per element, so two of them release in any order. */
const held = new WeakMap<HTMLElement, Held>();

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/** The element whose overflow the page scrolls by: `<html>` when it has one of its own, else the body. */
function pageElement() {
  const root = document.documentElement;
  const { overflowX, overflowY } = window.getComputedStyle(root);
  return overflowX === "visible" && overflowY === "visible"
    ? document.body
    : root;
}

function resolveTarget(
  target: UseScrollLockOptions["lockTarget"]
): HTMLElement | null {
  if (target === undefined) {
    return pageElement();
  }
  if (target === null) {
    return null;
  }
  if (typeof target === "string") {
    try {
      return document.querySelector<HTMLElement>(target);
    } catch {
      // Not a valid selector: nothing to lock.
      return null;
    }
  }
  // An element, or a ref to one (an element can have a `current` of its own).
  return "nodeType" in target ? target : target.current;
}

/**
 * The width the element's vertical scrollbar takes up: the page's for the
 * element that scrolls the page, its own for a box. Borders and margins
 * don't count, and a gutter kept by `scrollbar-gutter: stable` needs none.
 */
function scrollbarWidth(element: HTMLElement) {
  const root = document.documentElement;
  const page = element === root || element === pageElement();
  const style = window.getComputedStyle(page ? root : element);
  if (style.getPropertyValue("scrollbar-gutter").startsWith("stable")) {
    return 0;
  }
  if (page) {
    return Math.max(0, window.innerWidth - root.clientWidth);
  }
  const borders =
    (Number.parseFloat(style.borderLeftWidth) || 0) +
    (Number.parseFloat(style.borderRightWidth) || 0);
  return Math.max(0, element.offsetWidth - element.clientWidth - borders);
}

function hold(element: HTMLElement, widthReflow: boolean) {
  const current = held.get(element);
  if (current) {
    current.count += 1;
    return;
  }
  const { overflow, paddingRight } = element.style;
  held.set(element, { count: 1, overflow, paddingRight });
  // Measured while the scrollbar is still there.
  const scrollbar = widthReflow ? scrollbarWidth(element) : 0;
  if (scrollbar > 0) {
    const padding =
      Number.parseFloat(window.getComputedStyle(element).paddingRight) || 0;
    element.style.paddingRight = `${padding + scrollbar}px`;
  }
  element.style.overflow = "hidden";
}

function release(element: HTMLElement) {
  const current = held.get(element);
  if (!current) {
    return;
  }
  current.count -= 1;
  if (current.count > 0) {
    return;
  }
  held.delete(element);
  element.style.overflow = current.overflow;
  element.style.paddingRight = current.paddingRight;
}

/**
 * Locks an element's scrolling (the page's, by default): for modals,
 * drawers and menus. Locks are counted per element, so overlapping ones
 * release in any order, and the element's own styles come back when the
 * last one goes.
 * @param options - What to lock, whether to lock on mount, and whether to keep the width.
 */
export function useScrollLock(
  options: UseScrollLockOptions = {}
): UseScrollLockReturn {
  const { autoLock = true, lockTarget, widthReflow = true } = options;
  const [isLocked, setIsLocked] = React.useState(false);
  const [, rerender] = React.useReducer((count: number) => count + 1, 0);
  const latest = React.useRef({ lockTarget, widthReflow });
  /** Whether this hook means to hold a lock: `autoLock`, `lock` and `unlock` set it. */
  const wanted = React.useRef<boolean>(false);
  /** The element this hook holds locked. */
  const holding = React.useRef<HTMLElement | null>(null);

  useIsomorphicLayoutEffect(() => {
    latest.current = { lockTarget, widthReflow };
  });

  // Puts this hook's lock where it belongs: on the target while one is
  // wanted and the target exists, nowhere otherwise.
  const sync = React.useCallback(() => {
    const { lockTarget: next } = latest.current;
    const onPage =
      holding.current === document.body ||
      holding.current === document.documentElement;
    let target: HTMLElement | null = null;
    if (wanted.current) {
      // The page stays locked where it was: another lock that styles
      // `<html>` meanwhile mustn't move this one across.
      target =
        next === undefined && onPage ? holding.current : resolveTarget(next);
    }
    if (target === holding.current) {
      return;
    }
    if (holding.current) {
      release(holding.current);
    }
    if (target) {
      hold(target, latest.current.widthReflow);
    }
    holding.current = target;
    setIsLocked(target !== null);
  }, []);

  const lock = React.useCallback(() => {
    wanted.current = true;
    sync();
    if (!holding.current) {
      // The target isn't there yet: render once more, which reads a
      // `ref.current` passed in again and locks it if it has attached.
      rerender();
    }
  }, [sync]);

  const unlock = React.useCallback(() => {
    wanted.current = false;
    sync();
  }, [sync]);

  // Before the first paint, so the page never shows unlocked.
  useIsomorphicLayoutEffect(() => {
    if (!autoLock) {
      return;
    }
    lock();
    return unlock;
  }, [autoLock, lock, unlock]);

  // After every render: a ref that has just attached, or a target that
  // changed, takes the lock over.
  useIsomorphicLayoutEffect(() => {
    sync();
  });

  // Unmounting lets go of a lock taken with `lock`.
  useIsomorphicLayoutEffect(
    () => () => {
      if (holding.current) {
        release(holding.current);
        holding.current = null;
      }
    },
    []
  );

  return { isLocked, lock, unlock };
}

export type { UseScrollLockOptions, UseScrollLockReturn };
