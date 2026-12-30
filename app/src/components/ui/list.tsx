"use client";

import type React from "react";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

/** An item of the list. `status` is the id of the group it sits in. */
export interface ListItemData {
  /** Unique across the list. */
  id: string;
  /** Its title: the row's default content and what announcements say. */
  name: string;
  /** The id of the group (a `ListGroup`) the item sits in. */
  status: string;
}

/** Where an item sits: its group and its place there, 0 at the top. */
export interface ListSpot {
  index: number;
  status: string;
}

/** A move, as `onMoveStart` and `onMoveEnd` get it: one item from pick-up to drop. */
export interface ListMoveDetails {
  /** Where the item was when it was picked up. */
  from: ListSpot;
  /** The item's id. */
  id: string;
  /** Where it landed, or `null` when the move was cancelled. */
  to: ListSpot | null;
}

/** A pointer drag past its threshold: the item, its target, the pointer. */
interface ListDrag extends ListSpot {
  id: string;
  left: number;
  offsetY: number;
  width: number;
  y: number;
}

/** A pointer held on a row; it becomes a drag once it moves (or, on touch, once it is held). */
interface ListPress {
  active: boolean;
  id: string;
  left: number;
  offsetY: number;
  startX: number;
  startY: number;
  timer: number;
  touch: boolean;
  width: number;
  x: number;
  y: number;
}

/** A keyboard lift: the item and the list as it was, for Escape. */
interface ListLift {
  id: string;
  snapshot: ListItemData[];
}

/** The little a pointer event gives the list: a PointerEvent fits it. */
interface PointerLike {
  button: number;
  clientX: number;
  clientY: number;
  currentTarget: EventTarget | null;
  pointerId: number;
  pointerType: string;
  target: EventTarget | null;
}

/** The little a key event gives the list: a KeyboardEvent fits it. */
interface KeyLike {
  currentTarget: EventTarget | null;
  key: string;
  preventDefault: () => void;
  target: EventTarget | null;
}

interface ListContextValue {
  drag: ListDrag | null;
  helpId: string;
  items: ListItemData[];
  lift: string;
  list: string;
  onCancel: () => void;
  onDown: (id: string, event: PointerLike) => void;
  onKey: (id: string, event: KeyLike) => void;
  onLeave: (id: string) => void;
  onMove: (event: PointerLike) => void;
  onUp: (event: PointerLike) => void;
}

const ListContext = createContext({} as ListContextValue);

/** The group a header or row sits in, to tie its label to it. */
const ListGroupContext = createContext("");

const KEYS = ["ArrowUp", "ArrowDown", "Home", "End"];

/** A press that starts on one of these keeps its own click: no drag. */
const OWN_POINTER =
  "a, button, input, select, textarea, [contenteditable], [data-list-no-drag]";

/** How far a mouse moves before a press becomes a drag, in pixels. */
const SLOP = 4;

/** How long a finger rests on a row before it lifts, in milliseconds. */
const HOLD = 250;

/** The band at an edge that scrolls during a drag. */
const EDGE = 48;

const isActivate = (key: string) => key === " " || key === "Enter";

const itemsIn = (items: ListItemData[], status: string) =>
  items.filter((item) => item.status === status);

const placeOf = (items: ListItemData[], id: string): ListSpot => {
  const status = items.find((item) => item.id === id)?.status ?? "";
  return {
    index: itemsIn(items, status).findIndex((item) => item.id === id),
    status,
  };
};

/** The items with one moved to `index` among the other items of `status`. */
const moveItem = <T extends ListItemData>(
  items: T[],
  id: string,
  status: string,
  index: number
): T[] => {
  const item = items.find((other) => other.id === id);
  if (item === undefined) {
    return items;
  }
  const rest = items.filter((other) => other.id !== id);
  const others = rest.filter((other) => other.status === status);
  const moved = { ...item, status };
  if (others.length === 0) {
    return [...rest, moved];
  }
  const anchor = others[Math.min(index, others.length - 1)];
  const at = rest.indexOf(anchor) + (index < others.length ? 0 : 1);
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
};

/** The list root an element belongs to. */
const listOf = (node: Element) =>
  node.closest("[data-list]")?.getAttribute("data-list") ?? "";

/** The groups of a list, in the order they show. */
const groupsOf = (list: string) =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      `[data-list="${list}"] [data-list-group]`
    )
  ).map((group) => group.dataset.listGroup ?? "");

/** A group's name: its header's `name`, else the header's whole text, else the group's id. */
const groupName = (list: string, status: string) => {
  const header = document.querySelector<HTMLElement>(
    `[data-list="${list}"] [data-list-group="${status}"] [data-slot="list-header"]`
  );
  return header?.dataset.listName || header?.textContent?.trim() || status;
};

/** The place a pointer would drop on: the group under it and the gap among its other rows. */
const dropSpot = (
  list: string,
  x: number,
  y: number,
  held: string
): ListSpot | null => {
  const hit = document
    .elementsFromPoint(x, y)
    .find(
      (node) =>
        node instanceof HTMLElement &&
        node.dataset.listGroup !== undefined &&
        listOf(node) === list
    );
  if (!(hit instanceof HTMLElement)) {
    return null;
  }
  const rows = Array.from(
    hit.querySelectorAll<HTMLElement>("[data-list-item]")
  ).filter((row) => row.dataset.listItem !== held);
  const before = rows.findIndex((row) => {
    const box = row.getBoundingClientRect();
    return y < box.top + box.height / 2;
  });
  return {
    index: before === -1 ? rows.length : before,
    status: hit.dataset.listGroup ?? "",
  };
};

/** How far to scroll toward an edge the pointer is near: faster closer in. */
const edgeStep = (at: number, start: number, end: number) => {
  if (at < start + EDGE) {
    return -Math.ceil(((start + EDGE - at) / EDGE) * 12);
  }
  if (at > end - EDGE) {
    return Math.ceil(((at - (end - EDGE)) / EDGE) * 12);
  }
  return 0;
};

/** Near the top or bottom of a list that scrolls, or of the window, the pointer scrolls it. True when something scrolled. */
const edgeScroll = (list: string, y: number) => {
  const root = document.querySelector<HTMLElement>(`[data-list="${list}"]`);
  if (root !== null && root.scrollHeight > root.clientHeight) {
    const box = root.getBoundingClientRect();
    const before = root.scrollTop;
    root.scrollBy({ top: edgeStep(y, box.top, box.bottom) });
    return root.scrollTop !== before;
  }
  const before = window.scrollY;
  window.scrollBy({ top: edgeStep(y, 0, window.innerHeight) });
  return window.scrollY !== before;
};

/** Where an arrow, Home or End key takes a lifted item; null when it stays. Past a group's end it goes on to the next group. */
const stepOf = (
  items: ListItemData[],
  groups: string[],
  id: string,
  key: string
): ListSpot | null => {
  const here = placeOf(items, id);
  const size = itemsIn(items, here.status).length;
  const at = groups.indexOf(here.status);
  if (key === "Home" || key === "End") {
    const index = key === "Home" ? 0 : size - 1;
    return index === here.index ? null : { index, status: here.status };
  }
  if (key === "ArrowUp") {
    if (here.index > 0) {
      return { index: here.index - 1, status: here.status };
    }
    const previous = groups[at - 1];
    return previous === undefined
      ? null
      : { index: itemsIn(items, previous).length, status: previous };
  }
  if (here.index < size - 1) {
    return { index: here.index + 1, status: here.status };
  }
  const next = groups[at + 1];
  return next === undefined ? null : { index: 0, status: next };
};

/** The drop line: which side of this row the dragged one would land on. */
const dropOf = (items: ListItemData[], drag: ListDrag | null, id: string) => {
  if (drag === null || drag.id === id) {
    return "";
  }
  const rest = itemsIn(items, drag.status).filter(
    (other) => other.id !== drag.id
  );
  const at = rest.findIndex((other) => other.id === id);
  if (at === -1) {
    return "";
  }
  if (at === drag.index) {
    return "before";
  }
  return at === rest.length - 1 && drag.index === rest.length ? "after" : "";
};

/** Keeps a finger from scrolling the page while it drags a row. */
const holdStill = (event: Event) => {
  event.preventDefault();
};

const ROW =
  "relative flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-card-foreground text-sm shadow-xs [&_img]:pointer-events-none";

/** The line a dragged row would land on, at a row's top or bottom edge. */
const DROP_LINE =
  "data-[drop=after]:after:absolute data-[drop=before]:before:absolute data-[drop=after]:after:inset-x-1 data-[drop=before]:before:inset-x-1 data-[drop=before]:before:-top-[5px] data-[drop=after]:after:-bottom-[5px] data-[drop=after]:after:h-0.5 data-[drop=before]:before:h-0.5 data-[drop=after]:after:rounded-full data-[drop=before]:before:rounded-full data-[drop=after]:after:bg-primary data-[drop=before]:before:bg-primary";

export interface ListProviderProps<T extends ListItemData = ListItemData>
  extends Omit<React.ComponentProps<"div">, "defaultValue"> {
  /** Called when an item is dropped, or its move is cancelled (`to` is `null`). */
  onMoveEnd?: (details: ListMoveDetails) => void;
  /** Called when an item is picked up, by the pointer or the keyboard. */
  onMoveStart?: (details: ListMoveDetails) => void;
  /** Called with every item, in order, after each move. Set `value` from it. */
  onValueChange?: (value: T[]) => void;
  /** The items, in order. Render each group's rows from it. */
  value: T[];
}

/**
 * The list: holds the items and the drag, and stacks its groups. A row
 * moves up and down only: with the pointer (a press that moves, or a finger
 * held still for a moment) or the keyboard (Space or Enter lifts it, the
 * arrows move it, on past a group's end into the next, Space or Enter drops
 * it, and so does moving focus away, Escape puts it back), and a polite live
 * region says each move.
 *
 * @attr data-dragging Present while a row is dragged.
 */
export const ListProvider = <T extends ListItemData = ListItemData>(
  props: ListProviderProps<T>
) => {
  const {
    children,
    className,
    onMoveEnd,
    onMoveStart,
    onValueChange,
    value,
    ...rest
  } = props;
  const list = useId();
  const helpId = `${list}-help`;
  const press = useRef<ListPress | null>(null);
  const refocus = useRef("");
  const [drag, setDrag] = useState<ListDrag | null>(null);
  const [lift, setLift] = useState<ListLift | null>(null);
  const [said, setSaid] = useState("");
  const [turn, setTurn] = useState(0);
  const items = value;

  // After a move the row can be a new node: put focus back on it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` is the trigger, one per move
  useEffect(() => {
    if (refocus.current !== "") {
      const selector = `[data-list="${list}"] [data-list-item="${refocus.current}"]`;
      refocus.current = "";
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(selector)?.focus()
      );
    }
  }, [turn]);

  const land = (id: string) => {
    refocus.current = id;
    setTurn(turn + 1);
  };

  /** A polite region reads only a change: the same words twice in a row get a trailing no-break space. */
  const say = (message: string) => {
    setSaid((previous) =>
      previous === message ? `${message}\u00a0` : message
    );
  };

  const commit = (next: T[]) => {
    onValueChange?.(next);
  };

  const nameOf = (id: string) =>
    items.find((item) => item.id === id)?.name ?? "";
  const placeWords = (from: ListItemData[], id: string) => {
    const spot = placeOf(from, id);
    return `${groupName(list, spot.status)}, position ${spot.index + 1} of ${itemsIn(from, spot.status).length}`;
  };

  const dragOf = (held: ListPress, spot: ListSpot | null): ListDrag => ({
    id: held.id,
    index: spot?.index ?? 0,
    left: held.left,
    offsetY: held.offsetY,
    status: spot?.status ?? "",
    width: held.width,
    y: held.y,
  });

  /** The row's middle, where a drag that only goes up and down tests what's under it. */
  const middleOf = (held: ListPress) => held.left + held.width / 2;

  /** While a drag is held near an edge, keep scrolling, and keep the drop line where the pointer is. */
  const follow = () => {
    const held = press.current;
    if (held === null || !held.active) {
      return;
    }
    if (edgeScroll(list, held.y)) {
      setDrag(dragOf(held, dropSpot(list, middleOf(held), held.y, held.id)));
    }
    requestAnimationFrame(follow);
  };

  const begin = (held: ListPress) => {
    held.active = true;
    if (held.touch) {
      window.addEventListener("touchmove", holdStill, { passive: false });
    }
    const from = placeOf(items, held.id);
    setDrag(dragOf(held, from));
    say(
      `Picked up ${nameOf(held.id)} from ${groupName(list, from.status)}. Drop it on a group.`
    );
    onMoveStart?.({ from, id: held.id, to: from });
    requestAnimationFrame(follow);
  };

  const finish = () => {
    const held = press.current;
    press.current = null;
    if (held !== null) {
      window.clearTimeout(held.timer);
    }
    window.removeEventListener("touchmove", holdStill);
    return held;
  };

  // Pointer: a press on a row. It stays a click until it moves (or a finger holds still).
  const grab = (id: string, event: PointerLike) => {
    const row = event.currentTarget as HTMLElement;
    const start = event.target as Element;
    if (event.button !== 0 || start.closest(OWN_POINTER) !== null) {
      return;
    }
    // A press comes before the focus moves: end a keyboard lift here, so this press can drag.
    if (lift !== null) {
      dropLift(lift.id, lift);
    }
    row.setPointerCapture(event.pointerId);
    const box = row.getBoundingClientRect();
    const held: ListPress = {
      active: false,
      id,
      left: box.left,
      offsetY: event.clientY - box.top,
      startX: event.clientX,
      startY: event.clientY,
      timer: 0,
      touch: event.pointerType === "touch",
      width: box.width,
      x: event.clientX,
      y: event.clientY,
    };
    if (held.touch) {
      held.timer = window.setTimeout(() => {
        if (press.current === held) {
          begin(held);
        }
      }, HOLD);
    }
    press.current = held;
  };

  const track = (event: PointerLike) => {
    const held = press.current;
    if (held === null) {
      return;
    }
    held.x = event.clientX;
    held.y = event.clientY;
    const far =
      Math.hypot(event.clientX - held.startX, event.clientY - held.startY) >
      (held.touch ? SLOP * 2 : SLOP);
    if (!held.active) {
      if (far && held.touch) {
        finish();
      } else if (far) {
        begin(held);
      }
      return;
    }
    const spot = dropSpot(list, middleOf(held), event.clientY, held.id);
    if (spot !== null && drag !== null && spot.status !== drag.status) {
      say(`${nameOf(held.id)} is over ${groupName(list, spot.status)}.`);
    }
    setDrag(dragOf(held, spot));
  };

  const release = (event: PointerLike) => {
    const held = finish();
    if (held === null || !held.active) {
      return;
    }
    setDrag(null);
    const from = placeOf(items, held.id);
    const spot = dropSpot(list, middleOf(held), event.clientY, held.id);
    const name = nameOf(held.id);
    land(held.id);
    if (spot === null) {
      say(
        `Dropped outside the list. ${name} stays in ${placeWords(items, held.id)}.`
      );
      onMoveEnd?.({ from, id: held.id, to: null });
      return;
    }
    if (spot.status === from.status && spot.index === from.index) {
      say(`${name} stays in ${placeWords(items, held.id)}.`);
      onMoveEnd?.({ from, id: held.id, to: from });
      return;
    }
    const next = moveItem(items, held.id, spot.status, spot.index);
    commit(next);
    say(`Dropped ${name} in ${placeWords(next, held.id)}.`);
    onMoveEnd?.({ from, id: held.id, to: placeOf(next, held.id) });
  };

  const cancelPointer = () => {
    const held = finish();
    if (held === null || !held.active) {
      return;
    }
    setDrag(null);
    land(held.id);
    say(
      `Cancelled. ${nameOf(held.id)} stays in ${placeWords(items, held.id)}.`
    );
    onMoveEnd?.({ from: placeOf(items, held.id), id: held.id, to: null });
  };

  // Keyboard: Space or Enter lifts the row, the arrows move it, Space or Enter drops it, Escape cancels.
  const pickUp = (id: string) => {
    const from = placeOf(items, id);
    setLift({ id, snapshot: items });
    say(
      `Picked up ${nameOf(id)}, ${placeWords(items, id)}. The arrow keys move it, Space drops it, Escape cancels.`
    );
    onMoveStart?.({ from, id, to: from });
  };

  const dropLift = (id: string, held: ListLift) => {
    setLift(null);
    say(`Dropped ${nameOf(id)} in ${placeWords(items, id)}.`);
    onMoveEnd?.({
      from: placeOf(held.snapshot, id),
      id,
      to: placeOf(items, id),
    });
  };

  const cancelLift = (id: string, held: ListLift) => {
    commit(held.snapshot as T[]);
    setLift(null);
    land(id);
    say(
      `Cancelled. ${nameOf(id)} is back in ${placeWords(held.snapshot, id)}.`
    );
    onMoveEnd?.({ from: placeOf(held.snapshot, id), id, to: null });
  };

  const stepLift = (id: string, key: string) => {
    const target = stepOf(items, groupsOf(list), id, key);
    if (target === null) {
      say(`${nameOf(id)} can't move further that way.`);
      return;
    }
    const next = moveItem(items, id, target.status, target.index);
    commit(next);
    land(id);
    say(`${nameOf(id)}: ${placeWords(next, id)}.`);
  };

  /** A key on a lifted row: drop, cancel, or step. */
  const moveKey = (id: string, event: KeyLike, held: ListLift) => {
    const { key } = event;
    if (isActivate(key)) {
      event.preventDefault();
      dropLift(id, held);
    } else if (key === "Tab") {
      dropLift(id, held);
    } else if (key === "Escape") {
      event.preventDefault();
      cancelLift(id, held);
    } else if (KEYS.includes(key)) {
      event.preventDefault();
      stepLift(id, key);
    }
  };

  const pressKey = (id: string, event: KeyLike) => {
    const { key } = event;
    if (drag !== null) {
      if (key === "Escape") {
        event.preventDefault();
        cancelPointer();
      }
      return;
    }
    if (event.target !== event.currentTarget) {
      return;
    }
    if (lift === null || lift.id !== id) {
      if (isActivate(key)) {
        event.preventDefault();
        if (lift !== null) {
          dropLift(lift.id, lift);
        }
        pickUp(id);
      }
      return;
    }
    moveKey(id, event, lift);
  };

  /** Focus left a row: a lifted one is dropped where it is, as Tab does, unless the blur is its own move to a new place. */
  const leave = (id: string) => {
    if (lift !== null && lift.id === id && refocus.current !== id) {
      dropLift(id, lift);
    }
  };

  return (
    <ListContext.Provider
      value={{
        drag,
        helpId,
        items,
        lift: lift === null ? "" : lift.id,
        list,
        onCancel: cancelPointer,
        onDown: grab,
        onKey: pressKey,
        onLeave: leave,
        onMove: track,
        onUp: release,
      }}
    >
      <div
        className={cn(
          "flex w-full flex-col gap-4 data-dragging:select-none",
          className
        )}
        data-dragging={drag === null ? undefined : ""}
        data-list={list}
        data-slot="list"
        {...rest}
      >
        {children}
        <p className="sr-only" id={helpId}>
          Press Space or Enter to pick up an item. The arrow keys move it, Space
          or Enter drops it, and Escape cancels.
        </p>
        <p aria-live="polite" className="sr-only" role="status">
          {said}
        </p>
      </div>
    </ListContext.Provider>
  );
};

export interface ListGroupProps extends React.ComponentProps<"div"> {
  /** The id of the status this group holds: items with that `status`. */
  id: string;
}

/**
 * One group: the drop target for its rows, ringed while a row is over it.
 *
 * @attr data-over Present while a dragged row is over the group.
 */
export const ListGroup = (props: ListGroupProps) => {
  const { className, id, ...rest } = props;
  const { drag, list } = useContext(ListContext);

  return (
    <ListGroupContext.Provider value={id}>
      {/* biome-ignore lint/a11y/useSemanticElements: a <fieldset> brings its own border, padding and minimum width; this is one labelled group. */}
      <div
        aria-labelledby={`${list}-${id}-header`}
        className={cn(
          "flex shrink-0 flex-col overflow-hidden rounded-xl border bg-muted/50 ring-2 ring-transparent ring-inset transition-shadow duration-150 data-over:ring-primary motion-reduce:transition-none",
          className
        )}
        data-list-group={id}
        data-over={drag !== null && drag.status === id ? "" : undefined}
        data-slot="list-group"
        role="group"
        {...rest}
      />
    </ListGroupContext.Provider>
  );
};

export interface ListHeaderProps extends React.ComponentProps<"div"> {
  /** The status's color: a dot before the name. Any CSS color, a theme variable included. */
  color?: string;
  /**
   * The status's name: what announcements call the group, and the header's
   * text when it has no children. Without it, announcements read the
   * header's whole text, children and all.
   */
  name?: string;
}

/** A group's title row: a colored dot and the name, or your own children. */
export const ListHeader = (props: ListHeaderProps) => {
  const { children, className, color, name, ...rest } = props;
  const { list } = useContext(ListContext);
  const group = useContext(ListGroupContext);

  return (
    <div
      className={cn(
        "flex shrink-0 items-center gap-2 border-b px-3 py-2.5 font-medium text-sm",
        className
      )}
      data-list-name={name}
      data-slot="list-header"
      id={`${list}-${group}-header`}
      {...rest}
    >
      {children ?? (
        <>
          {color === undefined ? null : (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              data-slot="list-header-dot"
              style={{ backgroundColor: color }}
            />
          )}
          {name}
        </>
      )}
    </div>
  );
};

export type ListItemsProps = React.ComponentProps<"div">;

/** A group's rows, in order. */
export const ListItems = (props: ListItemsProps) => {
  const { className, ...rest } = props;

  return (
    <div
      className={cn("flex min-h-12 flex-1 flex-col gap-2 p-2", className)}
      data-slot="list-items"
      {...rest}
    />
  );
};

export interface ListItemProps extends Omit<React.ComponentProps<"div">, "id"> {
  /** The item's id. */
  id: string;
  /** The item's name: the row's content when it has no children. */
  name: string;
}

/**
 * A row: focusable, and dragged up and down by any part of it that isn't a
 * control of its own (a link, a button, a field, or anything marked
 * `data-list-no-drag`). While it is dragged, a copy follows the pointer
 * and the row stays dimmed in place.
 */
export const ListItem = (props: ListItemProps) => {
  const {
    children,
    className,
    id,
    name,
    onBlur,
    onKeyDown,
    onPointerCancel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    ...rest
  } = props;
  const {
    drag,
    helpId,
    items,
    lift,
    onCancel,
    onDown,
    onKey,
    onLeave,
    onMove,
    onUp,
  } = useContext(ListContext);
  const held = drag !== null && drag.id === id;

  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: a <button> can't hold the content, which can be blocks and controls of its own. */}
      <div
        aria-describedby={helpId}
        // Only a lifted row is pressed: `false` would make every row a toggle read as "not pressed".
        aria-pressed={lift === id ? true : undefined}
        aria-roledescription="draggable item"
        className={cn(
          ROW,
          "cursor-grab touch-manipulation select-none outline-none transition-[opacity,box-shadow] duration-150 [-webkit-touch-callout:none] focus-visible:ring-[3px] focus-visible:ring-ring/50 active:cursor-grabbing data-held:opacity-40 data-lifted:shadow-md data-lifted:ring-2 data-lifted:ring-primary motion-reduce:transition-none",
          DROP_LINE,
          className
        )}
        data-drop={dropOf(items, drag, id)}
        data-held={held ? "" : undefined}
        data-lifted={lift === id ? "" : undefined}
        data-list-item={id}
        data-slot="list-item"
        role="button"
        tabIndex={0}
        {...rest}
        onBlur={(event: React.FocusEvent<HTMLDivElement>) => {
          onBlur?.(event);
          onLeave(id);
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          onKey(id, event);
        }}
        onPointerCancel={(event) => {
          onPointerCancel?.(event);
          onCancel();
        }}
        onPointerDown={(event) => {
          onPointerDown?.(event);
          onDown(id, event);
        }}
        onPointerMove={(event) => {
          onPointerMove?.(event);
          onMove(event);
        }}
        onPointerUp={(event) => {
          onPointerUp?.(event);
          onUp(event);
        }}
      >
        {children ?? <p className="m-0 font-medium text-sm">{name}</p>}
      </div>
      {held && drag !== null ? (
        <div
          aria-hidden="true"
          className={cn(
            ROW,
            "pointer-events-none fixed z-50 cursor-grabbing shadow-lg ring-2 ring-primary",
            className
          )}
          data-slot="list-item-overlay"
          style={{
            left: `${drag.left}px`,
            top: `${drag.y - drag.offsetY}px`,
            width: `${drag.width}px`,
          }}
        >
          {children ?? <p className="m-0 font-medium text-sm">{name}</p>}
        </div>
      ) : null}
    </>
  );
};
