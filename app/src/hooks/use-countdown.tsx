"use client";

import React from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

interface CountdownControllers {
  /** Stops the countdown and puts the count back to `countStart`. */
  resetCountdown: () => void;
  /** Starts (or resumes) counting from the current count. */
  startCountdown: () => void;
  /** Pauses the countdown, keeping the current count. */
  stopCountdown: () => void;
}

interface CountdownOptions {
  /** The count it starts from, and goes back to on reset. */
  countStart: number;
  /**
   * The count it stops at. It never counts past it, and a count already
   * at or past it doesn't move. Moved further away while the countdown is
   * started, it lets the count go on.
   * @default 0
   */
  countStop?: number;
  /**
   * Milliseconds between steps.
   * @default 1000
   */
  intervalMs?: number;
  /**
   * Counts up instead of down.
   * @default false
   */
  isIncrement?: boolean;
}

type UseCountdownReturn = [
  /** The current count. */
  count: number,
  /** Functions that start, stop and reset it. Stable across renders. */
  controllers: CountdownControllers,
];

/** Whether `count` is at `stop`, or past it in the direction of counting. */
const hasReached = (count: number, stop: number, up: boolean) =>
  up ? count >= stop : count <= stop;

/** One step toward `stop`, landing on it rather than going past. */
const stepToward = (count: number, stop: number, up: boolean) => {
  if (hasReached(count, stop, up)) {
    return count;
  }
  return up ? Math.min(count + 1, stop) : Math.max(count - 1, stop);
};

/**
 * A count that steps by one on an interval, from `countStart` to
 * `countStop`, and stops there. It waits for `startCountdown`.
 * @param options - Where it starts and stops, how fast, and which way.
 */
export function useCountdown({
  countStart,
  countStop = 0,
  intervalMs = 1000,
  isIncrement = false,
}: CountdownOptions): UseCountdownReturn {
  const [count, setCount] = React.useState(countStart);
  // Started and not stopped or reset since. It stays true at `countStop`:
  // ticking also needs a count that hasn't got there yet.
  const [isRunning, setIsRunning] = React.useState(false);
  // Bumped by every reset, so a reset followed by a start gets a new
  // interval, and a full step, even when it was running.
  const [run, setRun] = React.useState(0);
  const latest = React.useRef({ countStart, countStop, isIncrement });

  // Stored while React commits, so a tick or a reset reads this render's
  // options, and a change to them doesn't restart the interval.
  useIsomorphicLayoutEffect(() => {
    latest.current = { countStart, countStop, isIncrement };
  });

  const isTicking = isRunning && !hasReached(count, countStop, isIncrement);
  // `null` when there is nothing to count: the interval is cleared on the
  // render that reaches `countStop`, not a tick later.
  const tickingRun = isTicking ? run : null;

  React.useEffect(() => {
    if (tickingRun === null) {
      return;
    }

    const id = setInterval(() => {
      const { countStop: stop, isIncrement: up } = latest.current;
      setCount((current) => stepToward(current, stop, up));
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [intervalMs, tickingRun]);

  // Made once, in state rather than a memo, which React may recompute: the
  // object and its functions keep their identity for the component's life.
  const [controllers] = React.useState<CountdownControllers>(() => ({
    resetCountdown: () => {
      setIsRunning(false);
      setCount(latest.current.countStart);
      setRun((current) => current + 1);
    },
    startCountdown: () => {
      setIsRunning(true);
    },
    stopCountdown: () => {
      setIsRunning(false);
    },
  }));

  return [count, controllers];
}

export type { CountdownControllers, CountdownOptions, UseCountdownReturn };
