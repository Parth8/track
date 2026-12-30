"use client";

import { Marquee as ArkMarquee } from "@ark-ui/react/marquee";
import type React from "react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface MarqueeProps
  extends Omit<React.ComponentProps<typeof ArkMarquee.Root>, "side"> {
  /**
   * Scrolls side to side (`horizontal`) or up and down (`vertical`).
   *
   * @default "horizontal"
   */
  orientation?: "horizontal" | "vertical";
  /**
   * Whether the ends fade out. The fade is a mask, so it fades into
   * whatever is behind the marquee (a card, a tinted band, an image).
   *
   * @default true
   */
  showEdges?: boolean;
}

export const Marquee = (props: MarqueeProps) => {
  const {
    speed = 50,
    showEdges = true,
    spacing = "16px",
    orientation = "horizontal",
    pauseOnInteraction = true,
    className,
    children,
    ...rest
  } = props;

  const side = orientation === "horizontal" ? "start" : "bottom";

  return (
    <ArkMarquee.Root
      className={cn(
        "group/marquee",
        "relative",
        "w-full max-w-full",
        "isolate",
        // The ends fade by a mask, into whatever is behind, never a colour.
        showEdges &&
          (orientation === "horizontal"
            ? "mask-x-from-75%"
            : "mask-y-from-75%"),
        // Under reduced motion the row scrolls instead: a fade would hide its first and last items.
        showEdges && "motion-reduce:mask-none",
        className
      )}
      data-orientation={orientation}
      data-pause-on-interaction={pauseOnInteraction ? "" : undefined}
      data-slot="marquee"
      pauseOnInteraction={pauseOnInteraction}
      side={side}
      spacing={spacing}
      speed={speed}
      {...rest}
    >
      {children}
    </ArkMarquee.Root>
  );
};

export const MarqueeContent = (
  props: React.ComponentProps<typeof ArkMarquee.Content>
) => {
  const { className, ...rest } = props;

  const viewportRef = useRef<HTMLDivElement>(null);

  // The copies after the first only make the loop: Ark hides them from screen
  // readers, and inert takes their links out of the tab order. autoFill adds
  // copies as the marquee grows, so mark each one as it comes.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const markCopies = () => {
      for (const copy of viewport.querySelectorAll(":scope > [data-clone]")) {
        copy.setAttribute("inert", "");
      }
    };
    markCopies();
    const observer = new MutationObserver(markCopies);
    observer.observe(viewport, { childList: true });
    return () => observer.disconnect();
  }, []);

  return (
    <ArkMarquee.Viewport
      className={cn(
        "flex overflow-hidden",
        "motion-reduce:overflow-auto",
        "motion-reduce:data-[orientation=vertical]:flex-col!"
      )}
      data-slot="marquee-viewport"
      ref={viewportRef}
    >
      <ArkMarquee.Content
        className={cn(
          "flex",
          "min-w-max",
          "delay-(--marquee-delay)",
          "data-[orientation=vertical]:flex-col motion-safe:data-[orientation=vertical]:animate-marquee-y",
          "data-[orientation=horizontal]:flex-row motion-safe:data-[orientation=horizontal]:animate-marquee-x",
          "data-reverse:[animation-direction:reverse]!",
          "group-data-paused/marquee:[animation-play-state:paused]!",
          "group-data-pause-on-interaction/marquee:group-hover/marquee:[animation-play-state:paused]!",
          "group-data-pause-on-interaction/marquee:group-focus-within/marquee:[animation-play-state:paused]!",
          "motion-reduce:data-clone:hidden!",
          className
        )}
        data-slot="marquee-content"
        {...rest}
      />
    </ArkMarquee.Viewport>
  );
};

export const MarqueeItem = (
  props: React.ComponentProps<typeof ArkMarquee.Item>
) => {
  const { className, ...rest } = props;

  return (
    <ArkMarquee.Item
      className={cn("w-full text-nowrap", className)}
      data-slot="marquee-item"
      {...rest}
    />
  );
};

/**
 * A band over one end, painted from the page's background to transparent.
 * `Marquee` no longer renders it (its `showEdges` fade is a mask, right on
 * any surface); it's kept for a fade painted in a colour of your own.
 */
export const MarqueeEdge = (
  props: React.ComponentProps<typeof ArkMarquee.Edge>
) => {
  const { className, ...rest } = props;

  return (
    <ArkMarquee.Edge
      className={cn(
        "absolute z-10",
        "group-data-[orientation=horizontal]/marquee:h-full group-data-[orientation=horizontal]/marquee:w-1/4",
        "group-data-[orientation=vertical]/marquee:h-1/4 group-data-[orientation=vertical]/marquee:w-full",
        "pointer-events-none",
        "from-background to-transparent",
        "data-[side=start]:bg-linear-to-r",
        "data-[side=end]:bg-linear-to-l",
        "data-[side=top]:bg-linear-to-b",
        "data-[side=bottom]:bg-linear-to-t",
        "motion-reduce:hidden",
        className
      )}
      data-slot="marquee-edge"
      {...rest}
    />
  );
};
