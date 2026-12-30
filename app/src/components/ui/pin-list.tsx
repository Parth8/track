"use client";

import { PinIcon } from "lucide-react";
import type React from "react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface PinListItem {
  /** An icon component, drawn in a tile at the row's start. */
  icon?: React.JSX.ElementType;
  /** A unique key: what `value` holds when the item is pinned. */
  id: string;
  /** A second line under the name. */
  info?: string;
  /** The item's name: the row's title and its pin button's name. */
  name: string;
}

interface PinListLabels {
  /**
   * The label over the pinned items.
   *
   * @default "Pinned"
   */
  pinned?: string;
  /**
   * The label over the rest.
   *
   * @default "All items"
   */
  unpinned?: string;
}

interface PinListProps
  extends Omit<React.ComponentProps<"div">, "defaultValue"> {
  /**
   * The ids pinned at first, when uncontrolled, in the order they show.
   *
   * @default []
   */
  defaultValue?: string[];
  /** Every item, in the order the unpinned ones show. */
  items: PinListItem[];
  /** The section labels. */
  labels?: PinListLabels;
  /** Called with the pinned ids when an item is pinned or unpinned. */
  onValueChange?: (value: string[]) => void;
  /** The pinned ids, in the order they show (controlled). */
  value?: string[];
}

interface PinListGroup {
  id: "pinned" | "unpinned";
  items: PinListItem[];
  label: string;
}

/**
 * The two sections, without an empty one: the pinned items in the order
 * they were pinned, then the rest in the order of `items`.
 */
const groupsOf = (
  items: PinListItem[],
  pinned: string[],
  labels: PinListLabels | undefined
): PinListGroup[] =>
  [
    {
      id: "pinned" as const,
      items: pinned
        .map((id) => items.find((item) => item.id === id))
        .filter((item): item is PinListItem => item !== undefined),
      label: labels?.pinned ?? "Pinned",
    },
    {
      id: "unpinned" as const,
      items: items.filter((item) => !pinned.includes(item.id)),
      label: labels?.unpinned ?? "All items",
    },
  ].filter((group) => group.items.length > 0);

/** Each moving part's place, by its `data-flip` key. */
type PinListBoxes = Map<string, { left: number; top: number }>;

/** A press on a pin, until the change it asked for renders. */
interface PinListPress {
  id: string;
  name: string;
  wasPinned: boolean;
}

/**
 * Every moving part's place, by its `data-flip` key, measured from the
 * root's corner so that a scroll in between doesn't count as a move.
 */
const measure = (root: HTMLElement): PinListBoxes => {
  const origin = root.getBoundingClientRect();
  const boxes: PinListBoxes = new Map();
  for (const el of root.querySelectorAll<HTMLElement>("[data-flip]")) {
    const box = el.getBoundingClientRect();
    boxes.set(el.dataset.flip ?? "", {
      left: box.left - origin.left,
      top: box.top - origin.top,
    });
  }
  return boxes;
};

/**
 * FLIP: each part that moved is put back where it was with `translate`
 * (no transition), then let go, so its own CSS transition carries it to
 * its new place. A part already moving is caught where it is. The item
 * that changed sections passes over the others. With reduced motion the
 * transition is off, so everything simply lands. Returns where the parts
 * land, where the next change from outside starts.
 */
const play = (root: HTMLElement, first: PinListBoxes, moved: string | null) => {
  const parts = [...root.querySelectorAll<HTMLElement>("[data-flip]")];
  for (const el of parts) {
    el.style.transition = "none";
    el.style.translate = "";
  }
  const last = measure(root);
  for (const el of parts) {
    const key = el.dataset.flip ?? "";
    const from = first.get(key);
    const to = last.get(key);
    el.style.translate =
      from && to ? `${from.left - to.left}px ${from.top - to.top}px` : "";
    el.style.zIndex = key === `item:${moved}` ? "1" : "";
  }
  // Read layout once, so the parts start from where they were.
  root.getBoundingClientRect();
  for (const el of parts) {
    el.style.transition = "";
    el.style.translate = "";
  }
  return last;
};

/**
 * Focus moves to the pin without scrolling, so the glide shows. Once the
 * row has landed, and if focus is still there, scroll it into view.
 */
const reveal = (button: HTMLElement) => {
  const row = button.closest<HTMLElement>("[data-slot=pin-list-item]");
  if (row === null) {
    return;
  }
  Promise.all(row.getAnimations().map((animation) => animation.finished)).then(
    () => {
      if (document.activeElement === button) {
        row.scrollIntoView({ block: "nearest" });
      }
    },
    // A newer change cut the glide short, and it reveals its own row.
    () => undefined
  );
};

/**
 * A list with a Pinned section on top. Pressing an item's pin moves it
 * between the sections, and every row that shifts glides to its new place
 * (a FLIP animation: measured before and after, moved with CSS
 * transforms). The pin is a toggle button with the item's name; the whole
 * row presses it, focus follows the item to its new place, and a polite
 * status line says what changed.
 */
export const PinList = (props: PinListProps) => {
  const {
    className,
    defaultValue = [],
    items,
    labels,
    onValueChange,
    value,
    ...rest
  } = props;

  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const before = useRef<PinListBoxes | null>(null);
  const pressed = useRef<PinListPress | null>(null);
  const settled = useRef<PinListBoxes | null>(null);
  const shown = useRef<string[] | null>(null);
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const [announcement, setAnnouncement] = useState("");

  const pinned = value ?? uncontrolled;
  const groups = groupsOf(items, pinned, labels);

  // A new `items` or `labels` moves rows at once: where they are now is where the next change from outside starts.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new `items` or `labels` is the trigger
  useLayoutEffect(() => {
    if (rootRef.current) {
      settled.current = measure(rootRef.current);
    }
  }, [items, labels]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new `pinned` is the trigger: the rows moved, so play them from where they were
  useLayoutEffect(() => {
    const root = rootRef.current;
    // A press measured the rows as it happened; a change from outside, such
    // as a new `value`, starts where they last landed.
    const first = before.current ?? settled.current;
    const press = pressed.current;
    before.current = null;
    pressed.current = null;
    const same =
      shown.current === null ||
      (shown.current.length === pinned.length &&
        shown.current.every((id, index) => id === pinned[index]));
    shown.current = pinned;
    if (!(root && first) || same) {
      return;
    }
    settled.current = play(root, first, press?.id ?? null);
    // Only a press that changed its item moves focus and is announced: one
    // the owner of `value` turned down says nothing.
    if (press === null || pinned.includes(press.id) === press.wasPinned) {
      return;
    }
    for (const button of root.querySelectorAll<HTMLElement>(
      "[data-slot=pin-list-pin]"
    )) {
      if (button.dataset.value === press.id) {
        button.focus({ preventScroll: true });
        reveal(button);
      }
    }
    const message = `${press.name} ${press.wasPinned ? "unpinned" : "pinned"}`;
    // A status region reads only a change: the same words again get a trailing no-break space.
    setAnnouncement((previous) =>
      previous === message ? `${message}\u00a0` : message
    );
  }, [pinned]);

  const toggle = (item: PinListItem) => {
    const root = rootRef.current;
    before.current = root ? measure(root) : null;
    const wasPinned = pinned.includes(item.id);
    pressed.current = { id: item.id, name: item.name, wasPinned };
    const next = wasPinned
      ? pinned.filter((id) => id !== item.id)
      : [...pinned, item.id];
    if (value === undefined) {
      setUncontrolled(next);
    }
    onValueChange?.(next);
  };

  return (
    <div
      className={cn("flex flex-col gap-6", className)}
      data-slot="pin-list"
      ref={rootRef}
      {...rest}
    >
      {groups.map((group) => (
        <div
          className="flex flex-col gap-2"
          data-group={group.id}
          data-slot="pin-list-group"
          key={group.id}
        >
          <p
            className="relative px-3 font-medium text-muted-foreground text-sm starting:opacity-0 transition-[translate,opacity] duration-300 ease-out motion-reduce:transition-none"
            data-flip={`label:${group.id}`}
            data-slot="pin-list-label"
            id={`${baseId}-${group.id}`}
          >
            {group.label}
          </p>
          <ul
            aria-labelledby={`${baseId}-${group.id}`}
            className="flex flex-col gap-2"
            data-slot="pin-list-items"
          >
            {group.items.map((item) => (
              <li
                className="group/pin-list-item relative flex items-center gap-3 rounded-2xl bg-muted p-2 pe-3 transition-[translate,background-color] duration-450 ease-[cubic-bezier(0.34,1.3,0.64,1)] hover:bg-accent motion-reduce:transition-none"
                data-flip={`item:${item.id}`}
                data-pinned={group.id === "pinned" ? "" : undefined}
                data-slot="pin-list-item"
                key={item.id}
              >
                {item.icon ? (
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground shadow-xs"
                    data-slot="pin-list-item-icon"
                  >
                    <item.icon aria-hidden="true" className="size-4.5" />
                  </span>
                ) : null}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold text-sm">
                    {item.name}
                  </span>
                  {item.info ? (
                    <span className="truncate font-medium text-muted-foreground text-xs">
                      {item.info}
                    </span>
                  ) : null}
                </span>
                <button
                  aria-label={`Pin ${item.name}`}
                  aria-pressed={group.id === "pinned"}
                  className={cn(
                    "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none transition-[opacity,background-color,color] duration-200",
                    // The whole row presses the pin, and shows its focus ring.
                    "after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50",
                    "aria-pressed:bg-primary aria-pressed:text-primary-foreground",
                    "not-aria-pressed:bg-background not-aria-pressed:text-muted-foreground not-aria-pressed:opacity-0 not-aria-pressed:pointer-coarse:opacity-100 not-aria-pressed:focus-visible:opacity-100 not-aria-pressed:group-hover/pin-list-item:opacity-100"
                  )}
                  data-slot="pin-list-pin"
                  data-value={item.id}
                  onClick={() => toggle(item)}
                  type="button"
                >
                  <PinIcon
                    aria-hidden="true"
                    className="size-4 group-data-pinned/pin-list-item:fill-current"
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="sr-only" data-slot="pin-list-status" role="status">
        {announcement}
      </p>
    </div>
  );
};
