"use client";

import { type ComponentProps, type CSSProperties, useId } from "react";
import { cn } from "@/lib/utils";

export interface Pin3DProps extends Omit<ComponentProps<"div">, "title"> {
  /**
   * Where the card goes. With it, the whole card is one link, named by
   * `title` (by the card's own text when there's no `title`); without it,
   * the card only shows the pin.
   */
  href?: string;
  /** The link's `rel`, such as `"noopener noreferrer"`. Only with `href`. */
  rel?: string;
  /** Where the link opens, such as `"_blank"` for a new tab. Only with `href`. */
  target?: string;
  /** The label on the pin, shown above the card while it's hovered. */
  title?: string;
}

/** The rings on the ground: when each starts its 6 s, and its size held still. */
const RINGS = [
  { delay: "0s", still: 0.35 },
  { delay: "-2s", still: 0.65 },
  { delay: "-4s", still: 0.95 },
];

/**
 * A card that lies back when hovered, as if a pin had been dropped on it:
 * a line of light rises from its middle to a label, and rings spread on
 * the ground around it. The tilt is a CSS transition and the rings a CSS
 * animation that runs only while the card is hovered or its link has
 * keyboard focus. With reduced motion the card stays upright and the
 * rings hold still; the label and the line still show, the line at its
 * full height from the start.
 */
export const Pin3D = (props: Pin3DProps) => {
  const { href, rel, target, title, className, children, ...rest } = props;
  const cardId = useId();

  return (
    <div
      className={cn("group/pin-3d relative isolate grid pt-12", className)}
      data-slot="pin-3d"
      {...rest}
    >
      {href ? (
        <a
          // Without a title, the card's own text names the link.
          aria-labelledby={title ? undefined : cardId}
          className="absolute inset-x-0 top-12 bottom-0 z-30 rounded-2xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          data-slot="pin-3d-link"
          href={href}
          rel={rel}
          target={target}
        >
          <span className="sr-only">{title}</span>
        </a>
      ) : title ? (
        // The pin's label is decoration (hidden below): this is what it says.
        <span className="sr-only">{title}</span>
      ) : null}
      <div className="perspective-[1000px]" data-slot="pin-3d-scene">
        <div
          className={cn(
            "relative overflow-hidden rounded-2xl border bg-card p-4 text-card-foreground shadow-lg",
            "transition-[transform,scale,border-color] duration-700 ease-out",
            "group-hover/pin-3d:border-foreground/20 group-has-focus-visible/pin-3d:border-foreground/20",
            "motion-safe:group-hover/pin-3d:rotate-x-40 motion-safe:group-hover/pin-3d:scale-80",
            "motion-safe:group-has-focus-visible/pin-3d:rotate-x-40 motion-safe:group-has-focus-visible/pin-3d:scale-80"
          )}
          data-slot="pin-3d-card"
          id={cardId}
        >
          {children}
        </div>
      </div>
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 z-20 opacity-0 transition-opacity duration-500",
          "group-hover/pin-3d:opacity-100 group-has-focus-visible/pin-3d:opacity-100"
        )}
        data-slot="pin-3d-perspective"
      >
        {title ? (
          <div className="absolute inset-x-0 top-0 flex justify-center">
            <span
              className="relative rounded-full bg-foreground px-4 py-1 font-medium text-background text-xs ring-1 ring-foreground/10"
              data-slot="pin-3d-label"
            >
              {title}
              <span className="absolute inset-x-4 -bottom-px h-px bg-linear-to-r from-primary/0 via-primary to-primary/0" />
            </span>
          </div>
        ) : null}
        <div className="perspective-[1000px] absolute inset-x-0 top-12 bottom-0">
          <div
            className="absolute inset-0 grid rotate-x-70 place-items-center"
            data-slot="pin-3d-rings"
          >
            {RINGS.map((ring) => (
              <div
                className={cn(
                  "size-45 rounded-full bg-primary/10 opacity-0 shadow-[0_8px_16px_--alpha(var(--color-foreground)/20%)] [grid-area:1/1]",
                  "motion-safe:animate-pin-3d-ring motion-safe:[animation-play-state:paused]",
                  "motion-safe:group-has-focus-visible/pin-3d:[animation-play-state:running] motion-safe:group-hover/pin-3d:[animation-play-state:running]",
                  "motion-reduce:scale-(--pin-3d-ring-still) motion-reduce:opacity-60"
                )}
                key={ring.delay}
                style={
                  {
                    "--pin-3d-ring-still": ring.still,
                    animationDelay: ring.delay,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <div
            className="absolute inset-x-0 -top-5 bottom-1/2 flex justify-center"
            data-slot="pin-3d-line"
          >
            <span className="h-full w-px origin-bottom bg-linear-to-b from-transparent to-primary blur-[2px] transition-transform duration-700 group-hover/pin-3d:scale-y-100 group-has-focus-visible/pin-3d:scale-y-100 motion-safe:scale-y-50" />
            <span className="absolute h-full w-px origin-bottom bg-linear-to-b from-transparent to-primary transition-transform duration-700 group-hover/pin-3d:scale-y-100 group-has-focus-visible/pin-3d:scale-y-100 motion-safe:scale-y-50" />
            <span className="absolute -bottom-0.5 size-1 rounded-full bg-primary blur-[3px]" />
            <span className="absolute -bottom-px size-0.5 rounded-full bg-primary-foreground" />
          </div>
        </div>
      </div>
    </div>
  );
};
