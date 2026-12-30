"use client";

import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";

export interface CountdownButtonProps extends Omit<ButtonProps, "children"> {
  /**
   * Start counting when the button is pressed. Turn it off to start the
   * count yourself with `running`.
   *
   * @default true
   */
  autoStart?: boolean;
  /** The label at rest; it names the button while it counts too. */
  children?: ReactNode;
  /**
   * The label while it counts, from the seconds left.
   *
   * @default (seconds) => `Wait ${seconds}s`
   */
  countingLabel?: (remaining: number) => ReactNode;
  /** Called when the count reaches zero and the button can be pressed again. */
  onComplete?: () => void;
  /**
   * Whether it's counting, to start and stop the count yourself (from a
   * server's retry-after, say). Set it back to `false` in `onComplete`.
   */
  running?: boolean;
  /**
   * How long the button waits before it can be pressed again, in seconds.
   *
   * @default 30
   */
  seconds?: number;
  /**
   * Show a fill behind the label that drains as the time runs out.
   *
   * @default true
   */
  showProgress?: boolean;
}

/** The labels share one grid cell; each fades and slides in when the state is its own. */
const LAYER =
  "invisible col-start-1 row-start-1 inline-flex items-center justify-center gap-[inherit] opacity-0 transition-[opacity,translate,visibility] duration-200 ease-out motion-reduce:translate-none";

/**
 * The fill's frame, clipped to the Button's inner corners: a box on its
 * edge whatever its border (a centred `content-box` the size of its
 * padding box, with its border's width; the `!` beats a page's unlayered
 * `border-box` reset). The Button itself clips nothing, so its touch
 * target, a `::after` on coarse pointers, stays whole.
 */
const CLIP =
  "pointer-events-none absolute top-1/2 left-1/2 box-content! size-full -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[inherit] border-transparent [border-style:inherit] [border-width:inherit]";

const waitFor = (seconds: number) => `Wait ${seconds}s`;

/**
 * A Button that runs your press handler, then waits: its label counts the
 * seconds down while presses stop (focus stays), and a fill drains behind
 * it. The fill is the clock: the `countdown-button` keyframes run for
 * `seconds` and their end is the count's end, so it never drifts; the
 * digits tick from a one-second interval. The state is one `data-state`
 * on a slot around the parts; CSS transitions swap the labels (only a
 * fade with reduced motion, and the fill hides). The widest label is laid
 * out unseen, so the width holds.
 *
 * @cssvar --countdown-button-duration The whole count, in seconds (`30s`).
 */
export const CountdownButton = (props: CountdownButtonProps) => {
  const {
    seconds = 30,
    autoStart = true,
    countingLabel = waitFor,
    running,
    onComplete,
    showProgress = true,
    onClick,
    className,
    children,
    ...rest
  } = props;
  const [started, setStarted] = useState(false);
  const [remaining, setRemaining] = useState(seconds);
  const counting = running ?? started;

  // The digits: from `seconds`, one less each second.
  useEffect(() => {
    if (!counting) {
      return;
    }
    setRemaining(seconds);
    const timer = window.setInterval(
      () => setRemaining((left) => Math.max(left - 1, 0)),
      1000
    );
    return () => window.clearInterval(timer);
  }, [counting, seconds]);

  const click = (event: MouseEvent<HTMLButtonElement>) => {
    if (counting) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
    if (autoStart && running === undefined) {
      setStarted(true);
    }
  };

  // The fill has drained: the count is over.
  const finish = () => {
    setStarted(false);
    onComplete?.();
  };

  return (
    <Button
      aria-disabled={counting || undefined}
      // Waiting, not broken: the count stays at full strength.
      className={cn("tabular-nums aria-disabled:opacity-100", className)}
      onClick={click}
      {...rest}
    >
      {/* The slot passes the Button's corners and border on to the frame. */}
      <span
        className="group/countdown contents rounded-[inherit] [border-style:inherit] [border-width:inherit]"
        data-slot="countdown-button-state"
        data-state={counting ? "counting" : "idle"}
        style={
          { "--countdown-button-duration": `${seconds}s` } as CSSProperties
        }
      >
        <span aria-hidden="true" className={CLIP}>
          <span
            className={cn(
              "pointer-events-none absolute inset-0 origin-left scale-x-0 bg-current/15 group-data-[state=counting]/countdown:animate-countdown-button motion-reduce:opacity-0 rtl:origin-right",
              !showProgress && "opacity-0"
            )}
            data-slot="countdown-button-progress"
            onAnimationEnd={finish}
          />
        </span>
        {/* The name stays the idle label while counting (the visible layers
            are hidden from the tree; the status says the wait). */}
        <span className="sr-only">{children}</span>
        <span className="relative grid">
          <span
            aria-hidden="true"
            className={cn(
              LAYER,
              "-translate-y-2 group-data-[state=idle]/countdown:visible group-data-[state=idle]/countdown:translate-y-0 group-data-[state=idle]/countdown:opacity-100"
            )}
          >
            {children}
          </span>
          <span
            aria-hidden="true"
            className={cn(
              LAYER,
              "translate-y-2 group-data-[state=counting]/countdown:visible group-data-[state=counting]/countdown:translate-y-0 group-data-[state=counting]/countdown:opacity-100"
            )}
          >
            {countingLabel(remaining)}
          </span>
          <span
            aria-hidden="true"
            className="invisible col-start-1 row-start-1"
          >
            {countingLabel(seconds)}
          </span>
        </span>
        <span
          className="sr-only"
          data-slot="countdown-button-status"
          role="status"
        >
          {counting ? countingLabel(seconds) : null}
        </span>
      </span>
    </Button>
  );
};
