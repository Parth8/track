"use client";

import React from "react";

interface UseStepActions {
  /** Whether there's a step after this one. */
  canGoToNextStep: boolean;
  /** Whether there's a step before this one. */
  canGoToPrevStep: boolean;
  /** Goes on a step, unless on the last. Stable across renders. */
  goToNextStep: () => void;
  /** Goes back a step, unless on the first. Stable across renders. */
  goToPrevStep: () => void;
  /** Goes back to step 1. Stable across renders. */
  reset: () => void;
  /**
   * Goes to a step, or one computed from the current, like `useState`'s
   * setter. Throws for anything but a whole number from 1 to `maxStep`.
   * Stable across renders.
   */
  setStep: React.Dispatch<React.SetStateAction<number>>;
}

type SetStepCallbackType = (step: number | ((step: number) => number)) => void;

/** The step to show: the last one when `maxStep` has shrunk below it. */
const stepWithin = (step: number, maxStep: number) =>
  step > maxStep ? Math.max(1, Math.floor(maxStep)) : step;

/**
 * A step number for a wizard or a multi-step form, from 1 to `maxStep`,
 * with what it takes to move between steps.
 * @param maxStep - The number of steps: the last step's number.
 */
export function useStep(maxStep: number): [
  /**
   * The current step: 1 at first, and the last step whenever `maxStep`
   * falls below it. Never less than 1.
   */
  currentStep: number,
  /** Whether it can move, and the functions that move it. */
  actions: UseStepActions,
] {
  const [storedStep, setStoredStep] = React.useState(1);
  // The step every move so far asked for, ahead of the render that shows
  // it. Two moves in one handler build on each other, as `useState`'s
  // updaters do, and a bad step throws in the handler that asked for it
  // rather than in the next render. Only the functions below write it, so
  // they belong in handlers and effects: a render React throws away would
  // leave its move here.
  const latestStep = React.useRef(1);
  const latestMax = React.useRef(maxStep);

  // An insertion effect runs before every layout effect, a child's
  // included, so a step that moves on from its own layout effect on mount
  // sees the new `maxStep`. The server runs none of them, nor any handler.
  React.useInsertionEffect(() => {
    latestMax.current = maxStep;
  });

  const currentStep = stepWithin(storedStep, maxStep);
  const canGoToNextStep = currentStep + 1 <= maxStep;
  const canGoToPrevStep = currentStep - 1 > 0;

  const moveTo = React.useCallback((step: number) => {
    latestStep.current = step;
    setStoredStep(step);
  }, []);

  const setStep = React.useCallback<SetStepCallbackType>(
    (step) => {
      const max = latestMax.current;
      const newStep =
        typeof step === "function"
          ? step(stepWithin(latestStep.current, max))
          : step;

      if (Number.isInteger(newStep) && newStep >= 1 && newStep <= max) {
        moveTo(newStep);
        return;
      }

      throw new Error("Step not valid");
    },
    [moveTo]
  );

  const goToNextStep = React.useCallback(() => {
    const max = latestMax.current;
    const step = stepWithin(latestStep.current, max);
    if (step + 1 <= max) {
      moveTo(step + 1);
    }
  }, [moveTo]);

  const goToPrevStep = React.useCallback(() => {
    const step = stepWithin(latestStep.current, latestMax.current);
    if (step - 1 > 0) {
      moveTo(step - 1);
    }
  }, [moveTo]);

  const reset = React.useCallback(() => {
    moveTo(1);
  }, [moveTo]);

  const actions = React.useMemo(
    () => ({
      canGoToNextStep,
      canGoToPrevStep,
      goToNextStep,
      goToPrevStep,
      reset,
      setStep,
    }),
    [
      canGoToNextStep,
      canGoToPrevStep,
      goToNextStep,
      goToPrevStep,
      reset,
      setStep,
    ]
  );

  return [currentStep, actions];
}

export type { UseStepActions };
