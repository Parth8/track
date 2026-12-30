"use client";

import { type MouseEvent, type ReactNode, useState } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";

export interface RecordButtonProps extends Omit<ButtonProps, "children"> {
  /**
   * Text beside the dot, such as the elapsed time. Its digits are
   * tabular, so a ticking clock doesn't shift.
   */
  children?: ReactNode;
  /**
   * Whether it starts out recording, when you leave `recording` to the
   * button.
   *
   * @default false
   */
  defaultRecording?: boolean;
  /** Called with the new state each time the button is pressed. */
  onRecordingChange?: (recording: boolean) => void;
  /**
   * Whether it's recording, to keep that state yourself. Pair it with
   * `onRecordingChange`.
   */
  recording?: boolean;
  /**
   * What the button says it does at rest, for screen readers, before the
   * visible label.
   *
   * @default "Start recording"
   */
  startLabel?: ReactNode;
  /**
   * What the button says it does while recording, for screen readers,
   * before the visible label.
   *
   * @default "Stop recording"
   */
  stopLabel?: ReactNode;
}

/**
 * A record and stop button: a red dot at rest; pressed, the dot squares
 * off into a stop sign, a red fill grows in behind it and a ring keeps
 * leaving the button's edge. The state is one `data-state` on a slot
 * around the parts; CSS transitions clip the dot and fade the fill, and
 * the ring is the `record-button` keyframes (scale and opacity). With
 * reduced motion the ring is left out and the rest only fades. Its name
 * says the action, Start recording or Stop recording, then the label.
 */
export const RecordButton = (props: RecordButtonProps) => {
  const {
    recording,
    defaultRecording = false,
    onRecordingChange,
    startLabel = "Start recording",
    stopLabel = "Stop recording",
    variant = "secondary",
    size,
    onClick,
    children,
    ...rest
  } = props;
  const [own, setOwn] = useState(defaultRecording);
  const on = recording ?? own;

  const click = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    setOwn(!on);
    onRecordingChange?.(!on);
  };

  return (
    <Button
      onClick={click}
      size={size ?? (children ? "lg" : "icon-lg")}
      variant={variant}
      {...rest}
    >
      {/* Its radius passes the Button's on: the fill and ring inherit theirs from it. */}
      <span
        className="group/record contents rounded-[inherit]"
        data-slot="record-button-state"
        data-state={on ? "recording" : "idle"}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px scale-75 rounded-[inherit] bg-destructive opacity-0 transition-[opacity,scale] duration-300 ease-out group-data-[state=recording]/record:scale-100 group-data-[state=recording]/record:opacity-100 motion-reduce:scale-none"
          data-slot="record-button-fill"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px rounded-[inherit] border-2 border-destructive opacity-0 group-data-[state=recording]/record:motion-safe:animate-record-button"
          data-slot="record-button-ring"
        />
        <span
          aria-hidden="true"
          className="relative size-3.5 shrink-0 bg-current text-destructive transition-[clip-path,color] duration-300 ease-out [clip-path:inset(0_round_50%)] group-data-[state=recording]/record:text-background motion-reduce:transition-colors group-data-[state=recording]/record:[clip-path:inset(1px_round_2px)]"
          data-slot="record-button-dot"
        />
        <span className="sr-only" data-slot="record-button-action">
          {on === false ? startLabel : null}
          {on ? stopLabel : null}
        </span>
        {children ? (
          <span
            className="relative tabular-nums transition-colors duration-300 group-data-[state=recording]/record:text-background"
            data-slot="record-button-label"
          >
            {children}
          </span>
        ) : null}
      </span>
    </Button>
  );
};
