"use client";

import type React from "react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { createPolymorphic } from "@/lib/as-child";

const ark = {
  button: createPolymorphic("button"),
};

const ITEM = '[data-slot="dock-item"]';
const PART = '[data-slot="dock-item"], [data-slot="dock-separator"]';

/** How long a clicked icon stays up when it bounces, in milliseconds. */
const BOUNCE_MS = 260;

interface Lens {
  distance: number;
  magnification: number;
  size: number;
}

/** The dock's own parts, in the order they're drawn: never a nested dock's. */
const partsOf = (dock: HTMLElement, selector: string) =>
  Array.from(dock.querySelectorAll<HTMLElement>(selector)).filter(
    (part) =>
      part.closest('[data-slot="dock"]') === dock &&
      !part.hasAttribute("disabled") &&
      part.getAttribute("aria-disabled") !== "true"
  );

/**
 * Grows each icon by how near it is to `x` (the pointer, in pixels from the
 * dock's left padding edge; null puts every icon back) on a cosine falloff,
 * as macOS does: full size under the pointer, nothing past `distance`. The
 * icons spread apart so none overlap, from the pointer outward, so the icon
 * under the pointer stays under it; the dock's surface widens to hold them.
 * Only transforms move (each part's `--dock-scale` and `--dock-shift`), so
 * the layout this reads never changes and the icons can't chase the pointer.
 */
const magnify = (dock: HTMLElement, x: number | null, lens: Lens) => {
  const slots = Array.from(dock.querySelectorAll<HTMLElement>(PART))
    .filter((part) => part.closest('[data-slot="dock"]') === dock)
    .map((part) => ({
      item: part.getAttribute("data-slot") === "dock-item",
      part,
      start: part.offsetLeft,
      width: part.offsetWidth,
    }))
    .sort((a, b) => a.start - b.start);
  const reach = Math.max(lens.magnification - lens.size, 0);
  const grows = slots.map((slot) => {
    if (x === null || !slot.item) {
      return 0;
    }
    const away =
      Math.abs(x - slot.start - slot.width / 2) / Math.max(lens.distance, 1);
    return away >= 1 ? 0 : (reach * (1 + Math.cos(Math.PI * away))) / 2;
  });
  // How much of the growth lies left of the pointer: the dock opens from there.
  let before = 0;
  for (const [index, slot] of slots.entries()) {
    if (x !== null) {
      const share = Math.min(
        Math.max((x - slot.start) / Math.max(slot.width, 1), 0),
        1
      );
      before += grows[index] * share;
    }
  }
  let total = 0;
  for (const [index, slot] of slots.entries()) {
    const grow = grows[index];
    slot.part.style.setProperty(
      "--dock-shift",
      `${total + grow / 2 - before}px`
    );
    slot.part.style.setProperty(
      "--dock-scale",
      `${(slot.width + grow) / Math.max(slot.width, 1)}`
    );
    total += grow;
  }
  dock.style.setProperty("--dock-grow-left", `${before}px`);
  dock.style.setProperty("--dock-grow-right", `${total - before}px`);
};

/**
 * One tab stop for the whole dock (a toolbar): the item last focused, else
 * the first; the arrow keys reach the others.
 */
const rove = (dock: HTMLElement, current: HTMLElement | null) => {
  const items = partsOf(dock, ITEM);
  const stop =
    current ??
    items.find((item) => item.getAttribute("tabindex") === "0") ??
    items[0];
  for (const item of items) {
    item.setAttribute("tabindex", item === stop ? "0" : "-1");
  }
};

/** The arrow keys, Home and End move focus along the dock (mirrored in RTL). */
const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
  const dock = event.currentTarget;
  const items = partsOf(dock, ITEM);
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (index < 0) {
    return;
  }
  const rtl = getComputedStyle(dock).direction === "rtl";
  const forward = rtl ? "ArrowLeft" : "ArrowRight";
  const backward = rtl ? "ArrowRight" : "ArrowLeft";
  let next = -1;
  if (event.key === forward) {
    next = (index + 1) % items.length;
  } else if (event.key === backward) {
    next = (index - 1 + items.length) % items.length;
  } else if (event.key === "Home") {
    next = 0;
  } else if (event.key === "End") {
    next = items.length - 1;
  }
  if (next < 0) {
    return;
  }
  event.preventDefault();
  items[next].focus();
};

export interface DockProps extends React.ComponentProps<"div"> {
  /**
   * How far from the pointer icons still grow, in pixels.
   *
   * @default 140
   */
  distance?: number;
  /**
   * An icon's size right under the pointer, in pixels.
   *
   * @default 80
   */
  magnification?: number;
  /**
   * Each icon's size at rest, in pixels.
   *
   * @default 48
   */
  size?: number;
}

/**
 * A macOS-style dock: a row of icons that grow as the pointer nears them and
 * spread apart to make room, with a label over the one under the pointer.
 * A toolbar: one tab stop, the arrow keys move along it, and the focused
 * icon grows as the hovered one does. With reduced motion nothing moves.
 *
 * @cssvar --dock-size Each icon's size at rest (from `size`).
 * @cssvar --dock-scale On each item: how much its icon is grown now.
 * @cssvar --dock-shift On each item: how far it's moved aside now.
 */
export const Dock = (props: DockProps) => {
  const {
    distance = 140,
    magnification = 80,
    size = 48,
    className,
    style,
    ...rest
  } = props;

  const ref = useRef<HTMLDivElement>(null);
  const lens = { distance, magnification, size };

  // The one tab stop holds as items come, go or are disabled, whichever
  // component renders them: a new item would otherwise be a tab stop too.
  useEffect(() => {
    const dock = ref.current;
    if (!dock) {
      return;
    }
    rove(dock, null);
    const observer = new MutationObserver(() => rove(dock, null));
    observer.observe(dock, {
      attributeFilter: ["disabled", "aria-disabled"],
      childList: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, []);

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: a toolbar is a composite widget: its arrow keys and the pointer's magnification belong to the group.
    <div
      aria-label="Dock"
      aria-orientation="horizontal"
      className={cn(
        "group/dock",
        "relative isolate",
        "inline-flex w-fit max-w-full items-end gap-2",
        "rounded-2xl p-2",
        // The surface: a layer that widens as the icons spread, so the dock's box never moves.
        "before:pointer-events-none before:absolute before:inset-y-0 before:-z-10",
        "before:[left:calc(var(--dock-grow-left,0px)*-1)] before:[right:calc(var(--dock-grow-right,0px)*-1)]",
        "before:rounded-[inherit] before:border before:border-border before:bg-background/75 before:shadow-lg before:backdrop-blur-md",
        "before:transition-[left,right] before:duration-200 before:ease-out",
        "motion-reduce:before:transition-none motion-reduce:before:[left:0] motion-reduce:before:[right:0]",
        className
      )}
      data-slot="dock"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          magnify(event.currentTarget, null, lens);
        }
      }}
      onFocus={(event) => {
        const item = (event.target as HTMLElement).closest<HTMLElement>(ITEM);
        if (!item) {
          return;
        }
        rove(event.currentTarget, item);
        if (item.matches(":focus-visible")) {
          magnify(
            event.currentTarget,
            item.offsetLeft + item.offsetWidth / 2,
            lens
          );
        }
      }}
      onKeyDown={moveFocus}
      onPointerLeave={(event) => magnify(event.currentTarget, null, lens)}
      onPointerMove={(event) => {
        if (event.pointerType === "touch") {
          return;
        }
        const dock = event.currentTarget;
        const x =
          event.clientX - dock.getBoundingClientRect().left - dock.clientLeft;
        magnify(dock, x, lens);
      }}
      ref={ref}
      role="toolbar"
      style={{ "--dock-size": `${size}px`, ...style } as React.CSSProperties}
      {...rest}
    />
  );
};

export interface DockItemProps extends React.ComponentProps<typeof ark.button> {
  /**
   * Shows the dot under the icon, as macOS marks an app that's open.
   *
   * @default false
   */
  active?: boolean;
  /**
   * Whether the icon bounces when clicked, as an app does when it opens.
   *
   * @default false
   */
  bounce?: boolean;
}

export const DockItem = (props: DockItemProps) => {
  const { active = false, bounce = false, className, onClick, ...rest } = props;

  return (
    <ark.button
      className={cn(
        "group/dock-item",
        "relative flex size-(--dock-size) shrink-0 items-end justify-center",
        "cursor-pointer outline-none",
        "transition-[translate] duration-200 ease-out [translate:var(--dock-shift,0px)_0]",
        // The dot under an open app.
        "after:absolute after:-bottom-1.5 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-foreground/70 after:opacity-0 after:transition-opacity",
        "data-active:after:opacity-100",
        "disabled:pointer-events-none disabled:opacity-50",
        "motion-reduce:transition-none motion-reduce:[translate:none]",
        className
      )}
      data-active={active ? "" : undefined}
      data-slot="dock-item"
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (bounce) {
          const item = event.currentTarget;
          item.setAttribute("data-bouncing", "");
          setTimeout(() => item.removeAttribute("data-bouncing"), BOUNCE_MS);
        }
      }}
      type="button"
      {...rest}
    />
  );
};

export const DockIcon = (props: React.ComponentProps<"span">) => {
  const { className, ...rest } = props;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-full origin-bottom items-center justify-center",
        "rounded-[24%] text-foreground",
        "transition-[scale,translate,box-shadow] duration-200 ease-out [scale:var(--dock-scale,1)]",
        "group-focus-visible/dock-item:ring-[3px] group-focus-visible/dock-item:ring-ring/50",
        "group-data-bouncing/dock-item:[translate:0_-35%]",
        "[&_img]:size-full [&_img]:rounded-[inherit] [&_img]:object-cover",
        "[&_svg:not([class*='size-'])]:size-1/2 [&_svg]:shrink-0",
        "motion-reduce:transition-none motion-reduce:[scale:1] motion-reduce:[translate:none]",
        className
      )}
      data-slot="dock-icon"
      {...rest}
    />
  );
};

export const DockLabel = (props: React.ComponentProps<"span">) => {
  const { className, ...rest } = props;

  return (
    <span
      className={cn(
        "pointer-events-none absolute bottom-full left-1/2 z-10 w-max",
        "rounded-md bg-foreground px-2 py-1 font-medium text-background text-xs",
        // Over the icon however much it has grown.
        "[translate:-50%_calc((1-var(--dock-scale,1))*var(--dock-size,48px)-0.5rem)]",
        "opacity-0 transition-[opacity,translate] duration-200 ease-out",
        "group-hover/dock-item:opacity-100 group-focus-visible/dock-item:opacity-100",
        "motion-reduce:transition-none motion-reduce:[translate:-50%_-0.5rem]",
        className
      )}
      data-slot="dock-label"
      {...rest}
    />
  );
};

export const DockSeparator = (props: React.ComponentProps<"hr">) => {
  const { className, ...rest } = props;

  return (
    <hr
      aria-orientation="vertical"
      className={cn(
        "mx-1 my-1.5 h-auto w-px shrink-0 self-stretch border-0 bg-border",
        "transition-[translate] duration-200 ease-out [translate:var(--dock-shift,0px)_0]",
        "motion-reduce:transition-none motion-reduce:[translate:none]",
        className
      )}
      data-slot="dock-separator"
      {...rest}
    />
  );
};
