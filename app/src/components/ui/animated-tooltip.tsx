"use client";

import type React from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useEffect, useId, useState } from "react";
import { cn } from "@/lib/utils";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

export interface AnimatedTooltipItem {
  /** What the person is: a role, a team, a title. The tooltip's second line. */
  designation: string;
  /** Makes the avatar a link (a profile, a page). Without it, it's a button. */
  href?: string;
  /** A unique key for the person. */
  id: string | number;
  /** The photo's URL. Initials of `name` show without one, while it loads, or if it fails. */
  image?: string;
  /** The person's name: the tooltip's first line and the avatar's name. */
  name: string;
  /**
   * Called when the avatar is pressed, such as to open the person's profile
   * in a dialog. Without it and without `href`, the button only gives
   * keyboard users a way to reach the tooltip.
   */
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
}

interface AnimatedTooltipProps extends React.ComponentProps<"ul"> {
  /** The people in the row, in order. */
  items: AnimatedTooltipItem[];
}

/** Up to two initials, shown while a photo loads or when it fails. */
const initialsOf = (name: string) =>
  name
    .split(" ")
    .filter((part) => part.length > 0)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

/** Where the pointer is across the avatar: -1 at its left edge, 1 at its right. */
const swayAt = (clientX: number, rect: DOMRect) =>
  Math.max(
    -1,
    Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1)
  ).toFixed(3);

/** The avatar, its focus ring and its lift when its tooltip shows. */
const TRIGGER =
  "relative block rounded-full outline-none transition-[scale] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover/animated-tooltip:scale-105 focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:transition-none motion-reduce:group-hover/animated-tooltip:scale-100";

/**
 * A row of overlapping avatars. Hovering one, or focusing it with the
 * keyboard, pops a tooltip with the person's name and role above it; the
 * tooltip swings toward the pointer as it moves across the avatar, and
 * eases back when it leaves. Escape hides it until the pointer or focus
 * moves on. The pointer is one CSS variable (`--animated-tooltip-x`, -1 to
 * 1) on the item, never state; with reduced motion the tooltip only fades.
 *
 * @cssvar --animated-tooltip-tilt How far it rotates at an edge (`12deg`).
 * @cssvar --animated-tooltip-sway How far it slides at an edge (`14px`).
 */
export const AnimatedTooltip = (props: AnimatedTooltipProps) => {
  const { className, items, ...rest } = props;

  const baseId = useId();
  const [dismissed, setDismissed] = useState<string | number | null>(null);
  const [hovered, setHovered] = useState<string | number | null>(null);

  // Escape hides a tooltip the pointer opened too, wherever focus is.
  useEffect(() => {
    if (hovered === null) {
      return;
    }
    const dismiss = (event: DocumentEventMap["keydown"]) => {
      if (event.key === "Escape") {
        setDismissed(hovered);
      }
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [hovered]);

  const sway = (event: PointerEvent<HTMLLIElement>) => {
    if (event.pointerType === "touch") {
      return;
    }
    event.currentTarget.style.setProperty(
      "--animated-tooltip-x",
      swayAt(event.clientX, event.currentTarget.getBoundingClientRect())
    );
  };

  const settle = (event: PointerEvent<HTMLLIElement>) => {
    event.currentTarget.style.removeProperty("--animated-tooltip-x");
    setDismissed(null);
    setHovered(null);
  };

  const dismissOnEscape = (
    event: KeyboardEvent<HTMLElement>,
    id: string | number
  ) => {
    if (event.key === "Escape") {
      setDismissed(id);
    }
  };

  return (
    <ul
      className={cn("flex items-center", className)}
      data-slot="animated-tooltip"
      {...rest}
    >
      {items.map((item, index) => (
        <li
          className="group/animated-tooltip relative -ms-3 first:ms-0 hover:z-30 has-focus-visible:z-30"
          data-slot="animated-tooltip-item"
          key={item.id}
          onPointerEnter={() => setHovered(item.id)}
          onPointerLeave={settle}
          onPointerMove={sway}
        >
          {item.href ? (
            <a
              aria-describedby={`${baseId}-${index}-designation`}
              aria-labelledby={`${baseId}-${index}-name`}
              className={TRIGGER}
              data-slot="animated-tooltip-trigger"
              href={item.href}
              onBlur={() => setDismissed(null)}
              onClick={item.onClick}
              onKeyDown={(event) => dismissOnEscape(event, item.id)}
            >
              <Avatar className="size-12 ring-2 ring-background">
                {item.image ? <AvatarImage alt="" src={item.image} /> : null}
                <AvatarFallback>{initialsOf(item.name)}</AvatarFallback>
              </Avatar>
            </a>
          ) : (
            <button
              aria-describedby={`${baseId}-${index}-designation`}
              aria-labelledby={`${baseId}-${index}-name`}
              className={TRIGGER}
              data-slot="animated-tooltip-trigger"
              onBlur={() => setDismissed(null)}
              onClick={item.onClick}
              onKeyDown={(event) => dismissOnEscape(event, item.id)}
              type="button"
            >
              <Avatar className="size-12 ring-2 ring-background">
                {item.image ? <AvatarImage alt="" src={item.image} /> : null}
                <AvatarFallback>{initialsOf(item.name)}</AvatarFallback>
              </Avatar>
            </button>
          )}
          <span
            className={cn(
              "pointer-events-none absolute bottom-full left-1/2 z-30 mb-3 flex w-max max-w-56 origin-bottom flex-col items-center rounded-md bg-foreground px-3.5 py-1.5 text-center text-background shadow-lg",
              "invisible opacity-0 [--animated-tooltip-lift:12px] [--animated-tooltip-scale:0.6] motion-reduce:[--animated-tooltip-motion:0]",
              // Centred by translate (left-1/2 and -50% centre it in either direction), plus the sway.
              "[translate:calc(-50%_+_var(--animated-tooltip-x,0)_*_var(--animated-tooltip-sway,14px)_*_var(--animated-tooltip-motion,1))_calc(var(--animated-tooltip-lift)_*_var(--animated-tooltip-motion,1))]",
              "[rotate:calc(var(--animated-tooltip-x,0)_*_var(--animated-tooltip-tilt,12deg)_*_var(--animated-tooltip-motion,1))]",
              "[scale:calc(1_-_(1_-_var(--animated-tooltip-scale))_*_var(--animated-tooltip-motion,1))]",
              "transition-[opacity,scale,translate,rotate,visibility] duration-150 ease-out",
              "group-hover/animated-tooltip:visible group-hover/animated-tooltip:opacity-100 group-hover/animated-tooltip:duration-500 group-hover/animated-tooltip:ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover/animated-tooltip:[--animated-tooltip-lift:0px] group-hover/animated-tooltip:[--animated-tooltip-scale:1]",
              "group-has-focus-visible/animated-tooltip:visible group-has-focus-visible/animated-tooltip:opacity-100 group-has-focus-visible/animated-tooltip:duration-500 group-has-focus-visible/animated-tooltip:ease-[cubic-bezier(0.34,1.56,0.64,1)] group-has-focus-visible/animated-tooltip:[--animated-tooltip-lift:0px] group-has-focus-visible/animated-tooltip:[--animated-tooltip-scale:1]",
              "data-dismissed:hidden"
            )}
            data-dismissed={dismissed === item.id ? "" : undefined}
            data-slot="animated-tooltip-content"
            role="tooltip"
          >
            <span
              className="font-semibold text-sm"
              id={`${baseId}-${index}-name`}
            >
              {item.name}
            </span>
            <span
              className="text-background/70 text-xs"
              id={`${baseId}-${index}-designation`}
            >
              {item.designation}
            </span>
            <span
              aria-hidden="true"
              className="absolute inset-x-6 -bottom-px h-px bg-linear-to-r from-transparent via-primary to-transparent"
              data-slot="animated-tooltip-accent"
            />
          </span>
        </li>
      ))}
    </ul>
  );
};
