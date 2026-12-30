"use client";

import type React from "react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { createPolymorphic } from "@/lib/as-child";

const ark = {
  button: createPolymorphic("button"),
};

const ITEM = '[data-slot="limelight-nav-item"]';

interface LimelightNavContextValue {
  select: (value: string) => void;
  value: string | null;
}

const LimelightNavContext = createContext<LimelightNavContextValue>({
  select: () => undefined,
  value: null,
});

/** The nav's own items, in order: never a nested nav's. */
const itemsOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>(ITEM)).filter(
    (item) =>
      item.closest('[data-slot="limelight-nav"]') === root &&
      !item.hasAttribute("disabled")
  );

/** Where `node` sits inside `root`, by layout (transforms don't move it). */
const offsetIn = (node: HTMLElement, root: HTMLElement) => {
  let left = 0;
  let current: HTMLElement | null = node;
  while (current && current !== root) {
    left += current.offsetLeft;
    current = current.offsetParent as HTMLElement | null;
  }
  return { left, width: node.offsetWidth };
};

/**
 * Centres the limelight over the active item. The first placement doesn't
 * slide; with no active item the light goes out.
 */
const place = (root: HTMLElement) => {
  const light = root.querySelector<HTMLElement>(
    '[data-slot="limelight-nav-light"]'
  );
  if (!light) {
    return;
  }
  const item = itemsOf(root).find((node) => node.hasAttribute("data-active"));
  if (!item) {
    light.removeAttribute("data-placed");
    return;
  }
  const box = offsetIn(item, root);
  light.style.setProperty(
    "--limelight-x",
    `${box.left + box.width / 2 - light.offsetWidth / 2}px`
  );
  if (!light.hasAttribute("data-placed")) {
    // Lands without sliding: the transition only applies once it's placed.
    light.getBoundingClientRect();
    light.setAttribute("data-placed", "");
  }
};

/** The arrow keys, Home and End move focus along the nav (mirrored in RTL). */
const moveFocus = (event: React.KeyboardEvent<HTMLElement>) => {
  const root = event.currentTarget;
  const items = itemsOf(root);
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (index < 0) {
    return;
  }
  const rtl = getComputedStyle(root).direction === "rtl";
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

export interface LimelightNavProps
  extends Omit<React.ComponentProps<"nav">, "defaultValue"> {
  /** The item lit at first, when uncontrolled. */
  defaultValue?: string;
  /** Called with an item's value when it's chosen. */
  onValueChange?: (value: string) => void;
  /** The lit item, when controlled. */
  value?: string;
}

/**
 * An icon bar with a light over the active item: a bar on the top edge that
 * casts a cone down onto the icon, and slides to the item chosen next. The
 * arrow keys move along the items; with reduced motion the light jumps.
 *
 * @cssvar --limelight-x The light's place, set from the active item.
 */
export const LimelightNav = (props: LimelightNavProps) => {
  const {
    defaultValue,
    onValueChange,
    value: valueProp,
    className,
    children,
    ...rest
  } = props;

  const ref = useRef<HTMLElement>(null);
  const [uncontrolled, setUncontrolled] = useState<string | null>(
    defaultValue ?? null
  );
  const value = valueProp === undefined ? uncontrolled : valueProp;

  const select = (next: string) => {
    if (valueProp === undefined) {
      setUncontrolled(next);
    }
    onValueChange?.(next);
  };

  // Re-placed when the lit item changes, and when anything resizes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the light follows the DOM the value changes, so it's the trigger.
  useEffect(() => {
    const root = ref.current;
    if (!root) {
      return;
    }
    place(root);
    const observer = new ResizeObserver(() => place(root));
    observer.observe(root);
    for (const item of itemsOf(root)) {
      observer.observe(item);
    }
    return () => observer.disconnect();
  }, [value]);

  return (
    <LimelightNavContext.Provider value={{ select, value }}>
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: the arrow keys move between the links and buttons inside. */}
      <nav
        className={cn(
          "group/limelight-nav",
          "relative isolate inline-flex h-16 items-center px-2",
          "rounded-lg border bg-card text-card-foreground",
          className
        )}
        data-slot="limelight-nav"
        onKeyDown={moveFocus}
        ref={ref}
        {...rest}
      >
        {children}
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute top-0 left-0 z-10 h-[5px] w-11 rounded-full bg-primary",
            "shadow-[0_50px_15px_var(--primary)]",
            "[translate:var(--limelight-x,0px)_0]",
            "opacity-0 data-placed:opacity-100",
            "data-placed:transition-[translate,opacity] data-placed:duration-400 data-placed:ease-in-out",
            "motion-reduce:transition-none!"
          )}
          data-slot="limelight-nav-light"
        >
          {/* The cone of light, down onto the icon. */}
          <span className="absolute inset-x-[-30%] top-[5px] h-14 bg-linear-to-b from-primary/30 to-transparent [clip-path:polygon(5%_100%,25%_0,75%_0,95%_100%)]" />
        </span>
      </nav>
    </LimelightNavContext.Provider>
  );
};

export interface LimelightNavItemProps
  extends React.ComponentProps<typeof ark.button> {
  /** The item's value: the nav's `value` when it's lit. */
  value: string;
}

export const LimelightNavItem = (props: LimelightNavItemProps) => {
  const { value, asChild, className, onClick, ...rest } = props;
  const { select, value: current } = useContext(LimelightNavContext);
  // The light skips a disabled item, so it's never the lit one.
  const active = current === value && !rest.disabled;
  // A link (through `asChild`) is the current page; a button switches a view
  // in place, so it's only the current one of its set.
  const currentKind = asChild ? "page" : "true";

  return (
    <ark.button
      aria-current={active ? currentKind : undefined}
      asChild={asChild}
      className={cn(
        "relative z-20 flex h-full cursor-pointer items-center justify-center gap-1.5 p-5",
        "rounded-md text-foreground outline-none",
        "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
        "[&>*]:opacity-40 [&>*]:transition-opacity [&>*]:duration-100 [&>*]:ease-in-out",
        "hover:[&>*]:opacity-70 data-active:[&>*]:opacity-100",
        "[&_svg:not([class*='size-'])]:size-6 [&_svg]:shrink-0",
        "disabled:pointer-events-none disabled:[&>*]:opacity-20",
        "motion-reduce:[&>*]:transition-none",
        className
      )}
      data-active={active ? "" : undefined}
      data-slot="limelight-nav-item"
      data-value={value}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        select(value);
      }}
      type="button"
      {...rest}
    />
  );
};
