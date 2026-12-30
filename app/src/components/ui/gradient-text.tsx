import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface GradientTextProps
  extends Omit<ComponentProps<"span">, "children"> {
  /** Whether the gradient keeps flowing; `false` holds it still. @default true */
  animate?: boolean;
  /**
   * The colours the text runs through, any CSS colours, start to end; the
   * gradient mirrors them so the loop has no seam. By default blue, purple
   * and pink.
   */
  colors?: string[];
  /**
   * One pass of the gradient through the text, in milliseconds.
   *
   * @default 3000
   */
  duration?: number;
  /** A soft glow of the same colours behind the text. @default false */
  glow?: boolean;
  /** The text. */
  text: string;
}

const DEFAULT_COLORS = [
  "oklch(0.62 0.21 259)",
  "oklch(0.6 0.24 300)",
  "oklch(0.66 0.24 354)",
];

/** The colours, then back again: the gradient's end meets its start. */
const gradientOf = (colors: string[]) =>
  `linear-gradient(90deg, ${[...colors, ...colors.slice(0, -1).reverse()].join(", ")})`;

/** The gradient over twice the text's width, clipped to its letters. */
const FILL =
  "bg-(image:--gradient-text-gradient) bg-clip-text bg-size-[200%_100%] text-transparent motion-reduce:animate-none [&:dir(rtl)]:[animation-direction:reverse] forced-colors:bg-none forced-colors:text-[CanvasText]";

/**
 * Text filled with a gradient that keeps flowing through its letters, for a
 * word or a headline that should catch the eye. The gradient is twice the
 * text's width and the `gradient-text` keyframes slide it one width, so the
 * loop is seamless; an optional glow is a blurred copy behind. CSS only;
 * with reduced motion the gradient holds still.
 *
 * @cssvar --gradient-text-duration One pass of the gradient (`3s`).
 */
export const GradientText = (props: GradientTextProps) => {
  const {
    animate = true,
    colors = DEFAULT_COLORS,
    duration,
    glow = false,
    text,
    className,
    ...rest
  } = props;
  const vars = {
    "--gradient-text-duration":
      duration === undefined ? undefined : `${duration}ms`,
    "--gradient-text-gradient": gradientOf(colors),
  } as CSSProperties;
  return (
    <span
      className={cn("relative inline-block", className)}
      data-slot="gradient-text"
      {...rest}
    >
      {glow ? (
        <span
          aria-hidden="true"
          className={cn(
            FILL,
            "pointer-events-none absolute inset-0 select-none opacity-60 blur-[0.35em]",
            animate && "animate-gradient-text"
          )}
          data-slot="gradient-text-glow"
          dir="auto"
          style={vars}
        >
          {text}
        </span>
      ) : null}
      <span
        className={cn(FILL, "relative", animate && "animate-gradient-text")}
        dir="auto"
        style={vars}
      >
        {text}
      </span>
    </span>
  );
};
