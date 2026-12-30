import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";

export interface ArrowButtonProps extends Omit<ButtonProps, "children"> {
  /** The label; the arrow goes after it, or before it when it points back. */
  children?: ReactNode;
  /**
   * Which way the arrow points: forward for "Next" and "Learn more", back
   * for "Previous". It also decides which side it slides in on.
   *
   * @default "right"
   */
  direction?: "left" | "right";
  /**
   * Show the arrow at rest; hover still nudges it on.
   *
   * @default false
   */
  showArrow?: boolean;
}

/**
 * The arrow is the Button's own `::before`, so the label stays the Button's
 * only content (a link through `render`, `asChild` or `href` keeps it): a
 * 16px box in the text's color, cut to Lucide's arrow-right by a mask
 * pinned to its far side, and moved after the label when it points
 * forward. Hidden while the Button loads. The Button's `::after` stays its
 * own: on coarse pointers it's the larger touch target.
 */
const ARROW =
  "before:h-4 before:shrink-0 before:bg-current before:mask-[url(data:image/svg+xml,%3Csvg%20xmlns=%27http://www.w3.org/2000/svg%27%20viewBox=%270%200%2024%2024%27%20fill=%27none%27%20stroke=%27black%27%20stroke-width=%272%27%20stroke-linecap=%27round%27%20stroke-linejoin=%27round%27%3E%3Cpath%20d=%27M5%2012h14%27/%3E%3Cpath%20d=%27m12%205%207%207-7%207%27/%3E%3C/svg%3E)] before:mask-size-[1rem] before:mask-no-repeat before:content-[''] before:forced-color-adjust-none before:transition-[width,mask-position,opacity] before:duration-200 before:ease-out motion-reduce:before:transition-opacity data-[state=loading]:before:invisible";

/**
 * Hidden at rest: the arrow's box is empty and the Button's gap closed (for
 * a text label: a label of several elements keeps its gap). Hover or
 * keyboard focus opens both, and the arrow, pinned to the box's far side,
 * slides out from behind the label.
 */
const SLIDES =
  "transition-[column-gap,transform,translate,scale,rotate] duration-200 ease-out not-has-[>*]:not-hover:not-focus-visible:gap-x-0 before:w-0 before:mask-right before:opacity-0 hover:before:w-4 hover:before:opacity-100 focus-visible:before:w-4 focus-visible:before:opacity-100 motion-reduce:transition-transform data-[state=loading]:gap-x-0";

/** Shown at rest, a step back; hover or keyboard focus nudges it on. */
const NUDGES =
  "before:w-4 before:mask-position-[right_0.125rem_center] hover:before:mask-right focus-visible:before:mask-right";

/**
 * A Button whose arrow slides in beside the label on hover or keyboard
 * focus, to say the action goes somewhere. CSS transitions: the arrow's box
 * and the Button's gap open from nothing (the button grows without
 * animating its width) while the arrow slides out from behind the label;
 * with reduced motion they open at once and the arrow fades in. The arrow
 * is drawn left to right, pointing right, and mirrored for `left` and in a
 * right-to-left layout. Its children are the Button's own, so it takes a
 * link the way the Button does.
 */
export const ArrowButton = (props: ArrowButtonProps) => {
  const {
    direction = "right",
    showArrow = false,
    className,
    children,
    ...rest
  } = props;

  return (
    <Button
      className={cn(
        ARROW,
        showArrow ? NUDGES : SLIDES,
        direction === "left"
          ? "before:-scale-x-100 rtl:before:scale-x-100"
          : "before:order-last rtl:before:-scale-x-100",
        className
      )}
      {...rest}
    >
      {children}
    </Button>
  );
};
