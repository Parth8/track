"use client";

import type { MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export interface LoadingButtonProps extends Omit<ButtonProps, "children"> {
  /** The label at rest; it names the button in both states. */
  children?: ReactNode;
  /**
   * The label while loading, such as "Saving…", beside the spinner. Leave
   * it and `spinnerPosition` out for the Button's own centered spinner.
   */
  loadingText?: ReactNode;
  /**
   * Which side of the label the spinner sits on while loading: `start` is
   * the left in a left-to-right page, the right in a right-to-left one.
   * Leave it and `loadingText` out for the Button's own centered spinner.
   */
  spinnerPosition?: "start" | "end";
}

/** Both labels share one grid cell; each fades and slides in when the state is its own. */
const LAYER =
  "col-start-1 row-start-1 inline-flex items-center justify-center gap-[inherit] opacity-0 transition-[opacity,translate] duration-200 ease-out motion-reduce:translate-none";

/**
 * The Button's `isLoading`, with a label of its own: with `loadingText` or
 * `spinnerPosition`, the label rolls up and out while a spinner and the
 * loading label roll in, then back when `isLoading` turns off. Both rows
 * share one grid cell, so the width holds. The state is one `data-state`
 * on the label slot; CSS transitions cross-fade and slide the rows (only
 * fade with reduced motion), and a polite status inside the button says
 * what's happening. Presses stop while it loads, and focus stays.
 */
export const LoadingButton = (props: LoadingButtonProps) => {
  const {
    isLoading = false,
    loadingText,
    spinnerPosition,
    onClick,
    className,
    children,
    ...rest
  } = props;
  // Without a loading label or a side, the spinner covers the label: the Button's own.
  const centered = loadingText === undefined && spinnerPosition === undefined;
  const loading = isLoading && !centered;

  const click = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      // Also stops the submit of a form's button.
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <Button
      aria-disabled={loading || undefined}
      className={className}
      isLoading={centered && isLoading}
      onClick={click}
      {...rest}
    >
      <span
        className="group/loading grid"
        data-slot="loading-button-label"
        data-state={loading ? "loading" : "idle"}
      >
        <span
          className={cn(
            LAYER,
            "-translate-y-2 group-data-[state=idle]/loading:translate-y-0 group-data-[state=idle]/loading:opacity-100"
          )}
        >
          {children}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            LAYER,
            "translate-y-2 group-data-[state=loading]/loading:translate-y-0 group-data-[state=loading]/loading:opacity-100",
            spinnerPosition === "end" && "flex-row-reverse"
          )}
        >
          <Spinner aria-hidden="true" />
          {loadingText ?? children}
        </span>
      </span>
      <span className="sr-only" data-slot="loading-button-status" role="status">
        {loading ? (loadingText ?? "Loading") : null}
      </span>
    </Button>
  );
};
