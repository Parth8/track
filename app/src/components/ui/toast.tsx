"use client";

import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import type React from "react";
import {
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

/*
 * Toasts called the way the `sonner` package calls them: `toast("Saved")`,
 * `toast.success(…)`, `toast.promise(…)`, shown by one `<Toaster />`. The
 * queue lives in this file, and the stack is plain markup: the newest toast
 * in front, the others peeking out behind it, spread out while the pointer
 * is on them or after Alt+T, swiped away by hand. The motion is CSS
 * transitions, and stops under reduced motion.
 */

/** Where the toasts stack: an edge of the screen, then a corner or its middle. */
export type Position =
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | "top-center"
  | "bottom-center";

type ToastTypes =
  | "normal"
  | "action"
  | "success"
  | "info"
  | "warning"
  | "error"
  | "loading"
  | "default";

type SwipeDirection = "top" | "right" | "bottom" | "left";

type Content = (() => React.ReactNode) | React.ReactNode;

/** A button in the toast: its label, and what a press does. */
export interface Action {
  actionButtonStyle?: React.CSSProperties;
  /** The button's text. */
  label: React.ReactNode;
  /**
   * Runs on a press, then the toast closes, unless it calls
   * `event.preventDefault()`.
   */
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

/** Classes for each part of a toast, and for each type. */
export interface ToastClassnames {
  actionButton?: string;
  cancelButton?: string;
  closeButton?: string;
  content?: string;
  default?: string;
  description?: string;
  error?: string;
  icon?: string;
  info?: string;
  loader?: string;
  loading?: string;
  success?: string;
  title?: string;
  toast?: string;
  warning?: string;
}

/** The icons a `Toaster` shows in place of its own, one type at a time. */
export interface ToastIcons {
  close?: React.ReactNode;
  error?: React.ReactNode;
  info?: React.ReactNode;
  loading?: React.ReactNode;
  success?: React.ReactNode;
  warning?: React.ReactNode;
}

/** A toast's options, as `toast(message, options)` takes them. */
export interface ExternalToast {
  /** A button that does something, like Undo, or your own element. */
  action?: Action | React.ReactNode;
  actionButtonStyle?: React.CSSProperties;
  /** A button that closes the toast, like Cancel, or your own element. */
  cancel?: Action | React.ReactNode;
  cancelButtonStyle?: React.CSSProperties;
  /** Classes for the toast. */
  className?: string;
  /** Classes for each of its parts. */
  classNames?: ToastClassnames;
  /** Whether it has a close button, over the `Toaster`'s `closeButton`. */
  closeButton?: boolean;
  /** A second line under the message. */
  description?: Content;
  descriptionClassName?: string;
  /** Whether swiping and its buttons close it. */
  dismissible?: boolean;
  /** How long it shows, in ms. `Infinity` keeps it until it's closed. */
  duration?: number;
  /** Replaces the type's icon; `null` shows none. */
  icon?: React.ReactNode;
  /** Updates the toast with this id when it's still showing. */
  id?: number | string;
  /** Swaps its background and text colors. */
  invert?: boolean;
  /** Runs when its timer closes it. */
  onAutoClose?: (toast: ToastT) => void;
  /** Runs when it's swiped away, closed by a button, or dismissed with `toast.dismiss()`. */
  onDismiss?: (toast: ToastT) => void;
  /** Its own place on the screen, in a stack of its own. */
  position?: Position;
  /** Tints it with its type's color. */
  richColors?: boolean;
  /** Styles for the toast. */
  style?: React.CSSProperties;
  testId?: string;
  /** Shows it only in the `Toaster` with this `id`. */
  toasterId?: string;
  /** Leaves the toast without its look, for your own classes. */
  unstyled?: boolean;
}

/** A toast as `toast.getToasts()` returns it. */
export interface ToastT extends Omit<ExternalToast, "id"> {
  /** Set while it's leaving: `toast.dismiss()` was called for it. */
  delete?: boolean;
  id: number | string;
  /** The element `toast.custom()` shows in place of the toast's parts. */
  jsx?: React.ReactNode;
  /** The promise a `toast.promise()` toast follows. */
  promise?: unknown;
  title?: Content;
  type?: ToastTypes;
}

interface ToastToDismiss {
  dismiss: boolean;
  id: number | string;
}

type ExternalResult = ExternalToast & { message?: React.ReactNode };

type PromiseResult<Data = unknown> =
  | React.ReactNode
  | ExternalResult
  | ((
      data: Data
    ) =>
      | React.ReactNode
      | ExternalResult
      | Promise<React.ReactNode | ExternalResult>);

/** What a promise's toast says while it's pending, then once it settles. */
export type PromiseData<Data = unknown> = Omit<ExternalToast, "description"> & {
  description?:
    | React.ReactNode
    // biome-ignore lint/suspicious/noExplicitAny: the value or the error, whichever it settled with.
    | ((data: any) => React.ReactNode | Promise<React.ReactNode>);
  // biome-ignore lint/suspicious/noExplicitAny: a rejection is typed any, so a handler can name its error's type.
  error?: PromiseResult<any>;
  finally?: () => void | Promise<void>;
  loading?: React.ReactNode;
  success?: PromiseResult<Data>;
};

const VISIBLE_TOASTS = 3;
const VIEWPORT_OFFSET = "24px";
const MOBILE_VIEWPORT_OFFSET = "16px";
const TOAST_LIFETIME = 4000;
const TOAST_WIDTH = 356;
const GAP = 14;
/** How far, in px, a swipe goes before it dismisses the toast. */
const SWIPE_THRESHOLD = 45;
/** How long a closed toast stays for its exit, in ms. */
const TIME_BEFORE_UNMOUNT = 200;
/** Dismissed toasts `toast.getHistory()` keeps, past which the oldest go. */
const MAX_HISTORY = 100;

// ───────────────────────────────────────────────────────────── the queue

type Subscriber = (toast: ToastT | ToastToDismiss) => void;

let counter = 1;
let history: ToastT[] = [];
const subscribers: Subscriber[] = [];
const dismissed = new Set<number | string>();
const pendingDismissals = new Map<number | string, number>();

/** The id a toast keeps: its own, or the next number. */
const idOf = (data?: { id?: number | string }) => {
  const id = data?.id;
  if (typeof id === "number" || (typeof id === "string" && id.length > 0)) {
    return id;
  }
  const next = counter;
  counter += 1;
  return next;
};

const publish = (data: ToastT | ToastToDismiss) => {
  for (const subscriber of [...subscribers]) {
    subscriber(data);
  }
};

const activeToasts = () => history.filter((item) => !dismissed.has(item.id));

/** Keeps the history short, without dropping a toast still on screen. */
const trimHistory = () => {
  let extra = history.length - MAX_HISTORY;
  if (extra <= 0) {
    return;
  }
  history = history.filter((item) => {
    if (extra > 0 && dismissed.has(item.id)) {
      dismissed.delete(item.id);
      extra -= 1;
      return false;
    }
    return true;
  });
};

/**
 * Listens for new, updated and dismissed toasts. The toasts already up
 * replay at once, so a `Toaster` mounted after a `toast()` still shows it.
 */
const subscribe = (subscriber: Subscriber) => {
  subscribers.push(subscriber);
  for (const item of activeToasts()) {
    subscriber(item);
  }
  return () => {
    const index = subscribers.indexOf(subscriber);
    if (index !== -1) {
      subscribers.splice(index, 1);
    }
  };
};

type CreateData = Omit<ExternalToast, "id"> & {
  id?: number | string;
  jsx?: React.ReactNode;
  message?: Content;
  promise?: unknown;
  type?: ToastTypes;
};

const create = (data: CreateData) => {
  const { message, ...rest } = data;
  const id = idOf(data);
  // A dismissal not yet sent is called off: the toast is still on screen,
  // so this updates it.
  const pending = pendingDismissals.get(id);
  if (pending !== undefined) {
    cancelAnimationFrame(pending);
    pendingDismissals.delete(id);
    dismissed.delete(id);
  }
  const dismissible = data.dismissible ?? true;
  if (dismissed.has(id)) {
    // The last toast with this id is gone: this one starts afresh.
    dismissed.delete(id);
    history = history.filter((item) => item.id !== id);
  }
  const existing = history.find((item) => item.id === id);
  if (existing) {
    const next = { ...existing, ...rest, dismissible, id, title: message };
    history = history.map((item) => (item.id === id ? next : item));
    publish(next);
  } else {
    const next: ToastT = { title: message, ...rest, dismissible, id };
    publish(next);
    history = [...history, next];
    trimHistory();
  }
  return id;
};

const dismiss = (id?: number | string) => {
  if (id === undefined || id === null) {
    for (const item of activeToasts()) {
      dismissed.add(item.id);
      publish({ dismiss: true, id: item.id });
    }
    return id;
  }
  dismissed.add(id);
  const pending = pendingDismissals.get(id);
  if (pending !== undefined) {
    cancelAnimationFrame(pending);
  }
  pendingDismissals.set(
    id,
    requestAnimationFrame(() => {
      pendingDismissals.delete(id);
      publish({ dismiss: true, id });
    })
  );
  return id;
};

const isHttpResponse = (data: unknown): data is Response =>
  !!data &&
  typeof data === "object" &&
  "ok" in data &&
  typeof data.ok === "boolean" &&
  "status" in data &&
  typeof data.status === "number";

/** Whether a result is options (`{ message, … }`), not something to show. */
const isExtendedResult = (value: unknown): value is ExternalResult =>
  !!value &&
  typeof value === "object" &&
  !isValidElement(value) &&
  !Array.isArray(value);

const promise = <Data,>(
  pending: Promise<Data> | (() => Promise<Data>),
  data?: PromiseData<Data>
) => {
  if (!data) {
    return;
  }
  let id: number | string | undefined;
  if (data.loading !== undefined) {
    id = create({
      ...data,
      description:
        typeof data.description === "function" ? undefined : data.description,
      message: data.loading,
      promise: pending,
      type: "loading",
    });
  }
  let shouldDismiss = id !== undefined;
  let result: ["resolve", Data] | ["reject", unknown] | undefined;
  /** Shows the settled state: its message, or its options with the message in them. */
  const settle = async (
    type: "success" | "error",
    // biome-ignore lint/suspicious/noExplicitAny: a state's message for any value.
    message: PromiseResult<any>,
    value: unknown
  ) => {
    shouldDismiss = false;
    const shown =
      typeof message === "function" ? await message(value) : message;
    const description =
      typeof data.description === "function"
        ? await data.description(value)
        : data.description;
    const settings = isExtendedResult(shown) ? shown : { message: shown };
    create({ description, id, type, ...settings });
  };
  // A function that throws before it returns a promise counts as a rejection.
  const running = new Promise<Data>((resolve) =>
    resolve(typeof pending === "function" ? pending() : pending)
  );
  const original = running
    .then(async (response) => {
      result = ["resolve", response];
      if (isValidElement(response)) {
        shouldDismiss = false;
        create({ id, message: response, type: "default" });
      } else if (isHttpResponse(response) && !response.ok) {
        if (data.error !== undefined) {
          await settle(
            "error",
            data.error,
            `HTTP error! status: ${response.status}`
          );
        }
      } else if (response instanceof Error) {
        if (data.error !== undefined) {
          await settle("error", data.error, response);
        }
      } else if (data.success !== undefined) {
        await settle("success", data.success, response);
      }
    })
    .catch(async (error: unknown) => {
      result = ["reject", error];
      if (data.error !== undefined) {
        await settle("error", data.error, error);
      }
    })
    .finally(() => {
      if (shouldDismiss) {
        // Still loading, and nothing to show for how it ended.
        dismiss(id);
        id = undefined;
      }
      data.finally?.();
    });
  /** The promise's own outcome: its value, or its rejection. */
  const unwrap = () =>
    new Promise<Data>((resolve, reject) => {
      original
        .then(() => {
          if (result?.[0] === "reject") {
            reject(result[1]);
          } else {
            resolve(result?.[1] as Data);
          }
        })
        .catch(reject);
    });
  if (typeof id !== "string" && typeof id !== "number") {
    return { unwrap };
  }
  return Object.assign(id, { unwrap });
};

type Message = (message: Content, data?: ExternalToast) => number | string;

const typed =
  (type: ToastTypes | undefined): Message =>
  (message, data) =>
    create({ ...data, message, type });

const getHistory = () => history;
const getToasts = () => activeToasts();

/**
 * Shows a toast: `toast("Saved")`, `toast.success(…)`, `toast.promise(save(),
 * { loading, success, error })`. Each returns the toast's id, for
 * `toast.dismiss(id)` or for an update with the same `id`. A mounted
 * `Toaster` shows it.
 */
export const toast = Object.assign(typed(undefined), {
  /** Shows your own element as the whole toast, without the toast's look. */
  custom: (
    jsx: (id: number | string) => React.ReactElement,
    data?: ExternalToast
  ) => {
    const id = idOf(data);
    create({ ...data, id, jsx: jsx(id), type: undefined });
    return id;
  },
  /** Closes one toast, or every toast without an id. */
  dismiss,
  error: typed("error"),
  /** Every toast shown so far, the closed ones too. */
  getHistory,
  /** The toasts on screen. */
  getToasts,
  info: typed("info"),
  /** A toast that stays until it's updated or closed, with a spinner. */
  loading: typed("loading"),
  message: typed(undefined),
  /**
   * A loading toast that follows a promise, then becomes its success or
   * error toast. The returned `unwrap()` gives the promise's own result.
   */
  promise,
  success: typed("success"),
  warning: typed("warning"),
});

// ─────────────────────────────────────── Base UI's toast manager calls

/**
 * A toast as Base UI's toast manager adds it: `timeout` (`0` keeps it until
 * it's closed), `actionProps` for its button, `onClose` once it has gone.
 */
export interface ToasterAddOptions {
  actionProps?: { children?: React.ReactNode; onClick?: () => void };
  description?: React.ReactNode;
  id?: string;
  onClose?: () => void;
  /** How screen readers announce it: every toast here is polite. */
  priority?: "low" | "high" | "polite" | "assertive";
  timeout?: number;
  title?: React.ReactNode;
  /** `success`, `error`, `warning`, `info` or `loading`. */
  type?: string;
}

const TYPED = ["success", "error", "warning", "info", "loading"] as const;

/** Base UI's options as this file's: the title is the message. */
const fromAddOptions = (options: ToasterAddOptions) => {
  const { actionProps, onClose, timeout } = options;
  const close = onClose ? () => onClose() : undefined;
  return {
    action:
      actionProps?.onClick === undefined
        ? undefined
        : { label: actionProps.children, onClick: actionProps.onClick },
    description: options.description,
    duration: timeout === 0 ? Number.POSITIVE_INFINITY : timeout,
    id: options.id,
    message: options.title,
    onAutoClose: close,
    onDismiss: close,
  };
};

/** Adds a toast from Base UI's options; returns its id. */
const addToast = (options: ToasterAddOptions) => {
  const { message, ...settings } = fromAddOptions(options);
  const type = TYPED.find((name) => name === options.type);
  return String(create({ ...settings, message, type }));
};

/** Base UI's options, rather than content or this file's own options (with a `message`). */
const isAddOptions = (value: unknown): value is ToasterAddOptions =>
  !!value &&
  typeof value === "object" &&
  Object.getPrototypeOf(value) === Object.prototype &&
  !("$$typeof" in value) &&
  !("message" in value);

/** What a promise's toast says at one stage, as Base UI's manager takes it. */
type AddMessage<Value> =
  | React.ReactNode
  | ToasterAddOptions
  | ((value: Value) => React.ReactNode | ToasterAddOptions);

/** A promise's toast as Base UI's manager takes it: loading, then success or error. */
export interface ToasterPromiseOptions<Value> {
  // biome-ignore lint/suspicious/noExplicitAny: a rejection is typed any, so a handler can name its error's type.
  error?: AddMessage<any>;
  loading: React.ReactNode | ToasterAddOptions;
  success?: AddMessage<Value>;
}

/** One stage's message as this file's: its text, or its options with the title as the message. */
const fromAddMessage = <Value,>(message: AddMessage<Value> | undefined) => {
  if (typeof message === "function") {
    return (value: Value) => {
      const result = message(value);
      return isAddOptions(result) ? fromAddOptions(result) : result;
    };
  }
  return isAddOptions(message) ? fromAddOptions(message) : message;
};

/**
 * A loading toast that follows a promise, as Base UI's manager raises it;
 * returns the promise, rejected on a failure as it was.
 */
const addPromise = <Value,>(
  pending: Promise<Value> | (() => Promise<Value>),
  messages: ToasterPromiseOptions<Value>
) => {
  const running = typeof pending === "function" ? pending() : pending;
  const { loading } = messages;
  promise(running, {
    error: fromAddMessage(messages.error),
    loading: isAddOptions(loading) ? loading.title : loading,
    success: fromAddMessage(messages.success),
  } as PromiseData<Value>);
  return running;
};

/**
 * `toast`, which also takes Base UI's toast manager calls (`add({ title })`,
 * `close(id)`, `promise(job, { loading, success, error })`), as the blocks
 * call it. There's one queue, so every toaster is the same one.
 */
const toaster = Object.assign(
  (message: Content, data?: ExternalToast) => toast(message, data),
  toast,
  {
    add: addToast,
    close: (id?: string) => {
      dismiss(id);
    },
    promise: addPromise,
  }
);

/** The toaster, for `<Toaster toaster={…} />` and Base UI's `add` and `close`. */
export const createToaster = () => toaster;

// ──────────────────────────────────────────────────────────── the stack

const defaultIcons: Required<Omit<ToastIcons, "close">> = {
  error: <OctagonXIcon aria-hidden="true" className="size-4" />,
  info: <InfoIcon aria-hidden="true" className="size-4" />,
  loading: (
    <Loader2Icon
      aria-hidden="true"
      className="size-4 animate-spin motion-reduce:animate-none"
    />
  ),
  success: <CircleCheckIcon aria-hidden="true" className="size-4" />,
  warning: <TriangleAlertIcon aria-hidden="true" className="size-4" />,
};

/**
 * Each type's tint with `richColors`: the theme's colors, or Tailwind's
 * where the theme has none.
 */
const RICH_COLORS: Partial<Record<ToastTypes, string>> = {
  error: "var(--destructive)",
  info: "var(--info, oklch(62.3% 0.214 259.815))",
  success: "var(--success, oklch(69.6% 0.17 162.48))",
  warning: "var(--warning, oklch(76.9% 0.188 70.08))",
};

const isAction = (action: unknown): action is Action =>
  !!action &&
  typeof action === "object" &&
  !isValidElement(action) &&
  "label" in action;

const show = (content: Content) =>
  typeof content === "function" ? content() : content;

interface HeightT {
  height: number;
  position: Position;
  toastId: number | string;
}

type Offset =
  | number
  | string
  | {
      bottom?: number | string;
      left?: number | string;
      right?: number | string;
      top?: number | string;
    };

/** The space from the screen's edges, as the list's CSS variables. */
const offsetStyle = (offset?: Offset, mobileOffset?: Offset) => {
  const styles: Record<string, string> = {};
  const sides = ["top", "right", "bottom", "left"] as const;
  const assign = (
    value: Offset | undefined,
    prefix: string,
    fallback: string
  ) => {
    for (const side of sides) {
      const own = typeof value === "object" ? value[side] : value;
      const next = own ?? fallback;
      styles[`${prefix}-${side}`] =
        typeof next === "number" ? `${next}px` : next;
    }
  };
  assign(offset, "--offset", VIEWPORT_OFFSET);
  assign(mobileOffset, "--mobile-offset", MOBILE_VIEWPORT_OFFSET);
  return styles;
};

/** The swipes that dismiss a toast: toward its edge, and toward its corner. */
const swipesOf = (position: Position): SwipeDirection[] => {
  const [y, x] = position.split("-");
  const directions: SwipeDirection[] = [];
  if (y === "top" || y === "bottom") {
    directions.push(y);
  }
  if (x === "left" || x === "right") {
    directions.push(x);
  }
  return directions;
};

const documentDirection = () => {
  if (typeof document === "undefined") {
    return "ltr";
  }
  const dir = document.documentElement.getAttribute("dir");
  if (!dir || dir === "auto") {
    return getComputedStyle(document.documentElement).direction;
  }
  return dir;
};

/** Slows a swipe the wrong way, so it gives without going. */
const dampen = (delta: number) => {
  const damped = delta * (1 / (1.5 + Math.abs(delta) / 20));
  return Math.abs(damped) < Math.abs(delta) ? damped : delta;
};

type Axis = "x" | "y";

type SwipeOut = "left" | "right" | "up" | "down";

/** The two sides along each axis: toward the start, then toward the end. */
const SIDES = {
  x: ["left", "right"],
  y: ["top", "bottom"],
} as const satisfies Record<Axis, [SwipeDirection, SwipeDirection]>;

/**
 * How far a drag along an axis moves the toast: all the way toward a side
 * it can be swiped off, slowed the other way.
 */
const dragAlong = (axis: Axis, delta: number, directions: SwipeDirection[]) => {
  const [start, end] = SIDES[axis];
  if (!(directions.includes(start) || directions.includes(end))) {
    return 0;
  }
  const free =
    delta < 0 ? directions.includes(start) : directions.includes(end);
  return free ? delta : dampen(delta);
};

/**
 * Where a released swipe sends the toast: off the side it went toward, if
 * it may go that way and went far or fast enough.
 */
const swipeOutOf = (
  axis: Axis,
  amount: number,
  elapsed: number,
  directions: SwipeDirection[]
): SwipeOut | null => {
  const [start, end] = SIDES[axis];
  const side = amount > 0 ? end : start;
  const far = Math.abs(amount) >= SWIPE_THRESHOLD;
  const fast = Math.abs(amount) / Math.max(1, elapsed) > 0.11;
  if (!(directions.includes(side) && (far || fast))) {
    return null;
  }
  if (side === "top") {
    return "up";
  }
  return side === "bottom" ? "down" : side;
};

/** The swipe's own move, on top of the toast's place. */
const SWIPE =
  "translateY(var(--swipe-amount-y, 0px)) translateX(var(--swipe-amount-x, 0px))";

/** A swiped toast's way out: on along the swipe, off its side. */
const SWIPE_OUT: Record<SwipeOut, string> = {
  down: "translateY(calc(var(--swipe-amount-y, 0px) + 100%)) translateX(var(--swipe-amount-x, 0px))",
  left: "translateY(var(--swipe-amount-y, 0px)) translateX(calc(var(--swipe-amount-x, 0px) - 100%))",
  right:
    "translateY(var(--swipe-amount-y, 0px)) translateX(calc(var(--swipe-amount-x, 0px) + 100%))",
  up: "translateY(calc(var(--swipe-amount-y, 0px) - 100%)) translateX(var(--swipe-amount-x, 0px))",
};

const MOVE = "transform 400ms, opacity 400ms, height 400ms, box-shadow 200ms";

/** What places a toast in its stack. */
interface Place {
  expandByDefault: boolean;
  expanded: boolean;
  front: boolean;
  frontHeight: number;
  gap: number;
  index: number;
  initialHeight: number;
  /** `1` when the stack grows down from the top edge, `-1` up from the bottom. */
  lift: number;
  mounted: boolean;
  offset: number;
  removed: boolean;
  swipeOut: SwipeOut | null;
  swiping: boolean;
  visible: boolean;
}

/**
 * Where a toast rests: past its edge until it has mounted, then in front,
 * or a step behind and smaller, or in its own row once spread out.
 */
const restingOf = (place: Place) => {
  const { expanded, front, gap, index, lift, mounted, offset } = place;
  if (!mounted) {
    return { opacity: 0, y: `translateY(${-lift * 100}%)` };
  }
  if (expanded) {
    const height = place.expandByDefault ? "auto" : `${place.initialHeight}px`;
    return { height, opacity: 1, y: `translateY(${lift * offset}px)` };
  }
  if (!front) {
    const scale = 1 - index * 0.05;
    return {
      height: `${place.frontHeight}px`,
      opacity: 1,
      y: `translateY(${lift * gap * index}px) scale(${scale})`,
    };
  }
  return { opacity: 1, y: "translateY(0)" };
};

/**
 * Where a closed toast goes: the front one back past its edge, one in the
 * spread-out stack out of its row, one behind into the pile.
 */
const leavingOf = (place: Place) => {
  const { expanded, front, lift, offset } = place;
  if (front) {
    return { transition: MOVE, y: `translateY(${-lift * 100}%)` };
  }
  if (expanded) {
    return {
      transition: MOVE,
      y: `translateY(calc(${lift * offset}px + ${-lift * 100}%))`,
    };
  }
  return { transition: "transform 500ms, opacity 200ms", y: "translateY(40%)" };
};

/** A toast's place and motion, as its inline style: the CSS transitions move it. */
const placementOf = (place: Place): React.CSSProperties => {
  const resting = restingOf(place);
  const style = {
    height: resting.height,
    opacity: place.visible ? resting.opacity : 0,
    transform: `${resting.y} ${SWIPE}`,
    transition: MOVE,
  };
  if (place.swipeOut) {
    return {
      ...style,
      opacity: 0,
      transform: `${resting.y} ${SWIPE_OUT[place.swipeOut]}`,
      transition: "transform 200ms ease-out, opacity 200ms ease-out",
    };
  }
  if (place.removed) {
    const leaving = leavingOf(place);
    return {
      ...style,
      opacity: 0,
      transform: `${leaving.y} ${SWIPE}`,
      transition: leaving.transition,
    };
  }
  return place.swiping ? { ...style, transition: "none" } : style;
};

/** The surface's colors when tinted by its type or inverted; the classes' otherwise. */
const surfaceOf = (
  type: ToastTypes | undefined,
  richColors: boolean | undefined,
  invert: boolean | undefined
): React.CSSProperties | undefined => {
  const tint = richColors && type ? RICH_COLORS[type] : undefined;
  if (tint) {
    return {
      backgroundColor: `color-mix(in oklab, ${tint} 10%, var(--popover))`,
      borderColor: `color-mix(in oklab, ${tint} 30%, var(--border))`,
      color: `color-mix(in oklab, ${tint} 75%, var(--popover-foreground))`,
    };
  }
  if (invert) {
    return {
      backgroundColor: "var(--popover-foreground)",
      borderColor: "var(--popover-foreground)",
      color: "var(--popover)",
    };
  }
};

const ICON_TYPES = new Set<ToastTypes>([
  "success",
  "info",
  "warning",
  "error",
  "loading",
]);

/** The toast's own icon, else the `Toaster`'s for its type (`null` hides it), else this file's. */
const iconOf = (item: ToastT, icons?: ToastIcons): React.ReactNode => {
  const { icon, type } = item;
  if (icon !== undefined || !type || !ICON_TYPES.has(type)) {
    return icon;
  }
  const key = type as keyof typeof defaultIcons;
  return icons?.[key] === undefined ? defaultIcons[key] : icons[key];
};

const BUTTON =
  "ms-auto flex h-6 shrink-0 cursor-pointer items-center rounded-sm border-0 px-2 font-medium text-xs outline-none transition-[opacity,box-shadow] duration-400 focus-visible:ring-2 focus-visible:ring-ring/50";

interface SonnerButtonProps {
  /** The toast's `action` or `cancel`: a label and a handler, or your own element. */
  button: Action | React.ReactNode;
  className?: string;
  kind: "action" | "cancel";
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  style?: React.CSSProperties;
  styled: boolean;
}

/** The toast's action or cancel button, or the element given in its place. */
const SonnerButton = (props: SonnerButtonProps) => {
  const { button, className, kind, onClick, style, styled } = props;
  if (isValidElement(button)) {
    return button;
  }
  if (!isAction(button)) {
    return null;
  }
  const action = kind === "action";

  return (
    <button
      className={cn(
        styled && BUTTON,
        styled &&
          (action
            ? "bg-popover-foreground text-popover"
            : "bg-black/8 text-popover-foreground dark:bg-white/30"),
        className
      )}
      data-action={action ? "" : undefined}
      data-button=""
      data-cancel={action ? undefined : ""}
      onClick={onClick}
      style={style}
      type="button"
    >
      {button.label}
    </button>
  );
};

interface ToastProps {
  actionButtonStyle?: React.CSSProperties;
  cancelButtonStyle?: React.CSSProperties;
  className?: string;
  classNames?: ToastClassnames;
  closeButton: boolean;
  closeButtonAriaLabel?: string;
  count: number;
  defaultRichColors?: boolean;
  descriptionClassName?: string;
  documentHidden: boolean;
  duration?: number;
  expandByDefault?: boolean;
  expanded: boolean;
  gap: number;
  heights: HeightT[];
  icons?: ToastIcons;
  index: number;
  interacting: boolean;
  invert?: boolean;
  position: Position;
  removeToast: (toast: ToastT) => void;
  setHeights: React.Dispatch<React.SetStateAction<HeightT[]>>;
  style?: React.CSSProperties;
  swipeDirections?: SwipeDirection[];
  toast: ToastT;
  unstyled?: boolean;
  visibleToasts: number;
}

/** A toast's height in the stack, measured at its natural height whatever it shows now. */
const naturalHeight = (node: HTMLElement) => {
  const before = node.style.height;
  node.style.height = "auto";
  const measured = node.offsetHeight;
  node.style.height = before;
  return measured;
};

/** One toast in the stack: its place, its timer, its swipe and its parts. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: one toast's state, timer and swipe, kept together so each port follows one function.
const SonnerToast = (props: ToastProps) => {
  const {
    classNames,
    closeButtonAriaLabel = "Close toast",
    documentHidden,
    expandByDefault = false,
    expanded,
    gap,
    heights,
    icons,
    index,
    interacting,
    position,
    removeToast,
    setHeights,
    toast: item,
    unstyled,
  } = props;
  const [mounted, setMounted] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const [swipeOut, setSwipeOut] = useState<SwipeOut | null>(null);
  const [swipeAxis, setSwipeAxis] = useState<Axis | null>(null);
  const [offsetBeforeRemove, setOffsetBeforeRemove] = useState(0);
  const [initialHeight, setInitialHeight] = useState(0);
  const toastRef = useRef<HTMLLIElement>(null);
  const latest = useRef(item);
  latest.current = item;
  const { action, cancel, description, id, jsx, title, type } = item;
  const duration = item.duration || props.duration || TOAST_LIFETIME;
  const remainingTime = useRef(duration);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);
  const dragStart = useRef(0);
  const deleting = useRef(false);
  const front = index === 0;
  const visible = index + 1 <= props.visibleToasts;
  const dismissible = item.dismissible !== false;
  const loading = type === "loading";
  const closeButton = item.closeButton ?? props.closeButton;
  const styled = !(jsx || item.unstyled || unstyled);
  const [yPosition, xPosition] = position.split("-");
  const directions = props.swipeDirections ?? swipesOf(position);

  // Its row once spread out: the toasts in front of it, and a gap after each.
  const heightIndex = Math.max(
    0,
    heights.findIndex((entry) => entry.toastId === id)
  );
  const offset =
    heightIndex * gap +
    heights.slice(0, heightIndex).reduce((sum, entry) => sum + entry.height, 0);
  const offsetRef = useRef(offset);
  offsetRef.current = offset;

  useEffect(() => {
    remainingTime.current = duration;
  }, [duration]);

  // Mounted after its first frame, so it slides in from its edge.
  useEffect(() => {
    setMounted(true);
  }, []);

  // Its height, for the stack: as it mounts, and again whenever what it
  // shows changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it shows is why it's measured again.
  useEffect(() => {
    const node = toastRef.current;
    if (!node) {
      return;
    }
    const measured = naturalHeight(node);
    setInitialHeight(measured);
    setHeights((current) => {
      const next = { height: measured, position, toastId: id };
      if (!current.some((entry) => entry.toastId === id)) {
        return [next, ...current];
      }
      return current.map((entry) => (entry.toastId === id ? next : entry));
    });
  }, [setHeights, id, title, description, jsx, action, cancel, position]);

  useEffect(
    () => () =>
      setHeights((current) => current.filter((entry) => entry.toastId !== id)),
    [setHeights, id]
  );

  const deleteToast = useCallback(() => {
    if (deleting.current) {
      return;
    }
    deleting.current = true;
    setRemoved(true);
    setOffsetBeforeRemove(offsetRef.current);
    setHeights((current) => current.filter((entry) => entry.toastId !== id));
    window.setTimeout(() => removeToast(latest.current), TIME_BEFORE_UNMOUNT);
  }, [id, removeToast, setHeights]);

  // The timer: paused while the stack is spread out or held, and while the
  // tab is hidden; it goes on from where it stopped.
  const paused = expanded || interacting || documentHidden;
  useEffect(() => {
    if (loading || duration === Number.POSITIVE_INFINITY || paused || removed) {
      return;
    }
    const started = Date.now();
    const timer = window.setTimeout(() => {
      latest.current.onAutoClose?.(latest.current);
      deleteToast();
    }, remainingTime.current);
    return () => {
      window.clearTimeout(timer);
      remainingTime.current -= Date.now() - started;
    };
  }, [loading, duration, paused, removed, deleteToast]);

  // `toast.dismiss()` for it.
  useEffect(() => {
    if (item.delete) {
      deleteToast();
      latest.current.onDismiss?.(latest.current);
    }
  }, [item.delete, deleteToast]);

  const setSwipe = (amountX: number, amountY: number) => {
    toastRef.current?.style.setProperty("--swipe-amount-x", `${amountX}px`);
    toastRef.current?.style.setProperty("--swipe-amount-y", `${amountY}px`);
  };

  const onPointerDown = (event: React.PointerEvent<HTMLLIElement>) => {
    const target = event.target as HTMLElement;
    if (
      event.button === 2 ||
      loading ||
      !dismissible ||
      target.closest("button, a, input, textarea, select")
    ) {
      return;
    }
    dragStart.current = Date.now();
    setOffsetBeforeRemove(offsetRef.current);
    // Keeps the swipe when the pointer leaves the toast.
    event.currentTarget.setPointerCapture(event.pointerId);
    setSwiping(true);
    pointerStart.current = { x: event.clientX, y: event.clientY };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLLIElement>) => {
    const start = pointerStart.current;
    if (!start || (window.getSelection()?.toString().length ?? 0) > 0) {
      return;
    }
    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    let axis = swipeAxis;
    if (!axis && (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1)) {
      axis = Math.abs(deltaX) > Math.abs(deltaY) ? "x" : "y";
      setSwipeAxis(axis);
    }
    setSwipe(
      axis === "x" ? dragAlong("x", deltaX, directions) : 0,
      axis === "y" ? dragAlong("y", deltaY, directions) : 0
    );
  };

  const onPointerUp = () => {
    if (!pointerStart.current || swipeOut) {
      return;
    }
    pointerStart.current = null;
    const node = toastRef.current;
    const read = (name: string) =>
      Number.parseFloat(node?.style.getPropertyValue(name) || "0");
    const amount = read(
      swipeAxis === "x" ? "--swipe-amount-x" : "--swipe-amount-y"
    );
    const out = swipeAxis
      ? swipeOutOf(
          swipeAxis,
          amount,
          Date.now() - dragStart.current,
          directions
        )
      : null;
    setSwiping(false);
    setSwipeAxis(null);
    if (!out) {
      setSwipe(0, 0);
      return;
    }
    setOffsetBeforeRemove(offsetRef.current);
    latest.current.onDismiss?.(latest.current);
    setSwipeOut(out);
    deleteToast();
  };

  const onClose = () => {
    if (loading || !dismissible) {
      return;
    }
    deleteToast();
    latest.current.onDismiss?.(latest.current);
  };

  const onCancel = (event: React.MouseEvent<HTMLButtonElement>) => {
    const current = latest.current.cancel;
    if (isAction(current) && dismissible) {
      current.onClick(event);
      deleteToast();
    }
  };

  const onAction = (event: React.MouseEvent<HTMLButtonElement>) => {
    const current = latest.current.action;
    if (!isAction(current)) {
      return;
    }
    current.onClick(event);
    if (!event.defaultPrevented) {
      deleteToast();
    }
  };

  const isExpanded = expanded || (expandByDefault && mounted);
  const placement = placementOf({
    expandByDefault,
    expanded: isExpanded,
    front,
    frontHeight: heights[0]?.height ?? 0,
    gap,
    index,
    initialHeight,
    lift: yPosition === "top" ? 1 : -1,
    mounted,
    offset: removed ? offsetBeforeRemove : offset,
    removed,
    swipeOut,
    swiping,
    visible,
  });
  const richColors = item.richColors ?? props.defaultRichColors;
  const invert = item.invert ?? props.invert;
  const surface = styled ? surfaceOf(type, richColors, invert) : undefined;
  const icon = iconOf(item, icons);
  const typeKey: keyof ToastClassnames =
    !type || type === "normal" || type === "action" ? "default" : type;

  return (
    <li
      className={cn(
        "rounded-2xl border bg-popover text-popover-foreground shadow-lg focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 group/toast absolute box-border touch-none outline-none [overflow-wrap:anywhere]",
        yPosition === "top" ? "top-0" : "bottom-0",
        xPosition === "left" && "left-0",
        xPosition === "right" && "right-0",
        "max-[600px]:inset-x-0 max-[600px]:w-[calc(100%-var(--mobile-offset-left)*2)]",
        styled &&
          "flex w-(--width) items-center gap-1.5 rounded-(--radius) border bg-popover p-4 text-[13px] text-popover-foreground shadow-[0_4px_12px_rgb(0_0_0/0.1)] focus-visible:shadow-[0_4px_12px_rgb(0_0_0/0.1),0_0_0_2px_rgb(0_0_0/0.2)]",
        // The toasts behind the front one hide their content while the stack is collapsed.
        "*:transition-opacity *:duration-400 data-[expanded=false]:data-[front=false]:data-[styled=true]:*:opacity-0",
        // Spread out, the gap above each toast keeps the pointer on the stack.
        "data-[expanded=true]:after:absolute data-[expanded=true]:after:bottom-full data-[expanded=true]:after:left-0 data-[expanded=true]:after:h-[calc(var(--gap)+1px)] data-[expanded=true]:after:w-full data-[expanded=true]:after:content-['']",
        "data-[swiping=true]:before:absolute data-[swiping=true]:before:-inset-x-full data-[swiping=true]:before:-inset-y-1/2 data-[swiping=true]:before:-z-1 data-[swiping=true]:before:content-['']",
        "motion-reduce:transition-none! motion-reduce:*:transition-none",
        props.className,
        item.className,
        classNames?.toast,
        item.classNames?.toast,
        classNames?.[typeKey],
        item.classNames?.[typeKey]
      )}
      data-dismissible={dismissible}
      data-expanded={isExpanded}
      data-front={front}
      data-index={index}
      data-invert={!!invert}
      data-mounted={mounted}
      data-promise={!!item.promise}
      data-removed={removed}
      data-rich-colors={!!richColors}
      data-sonner-toast=""
      data-styled={styled}
      data-swipe-direction={swipeOut ?? undefined}
      data-swipe-out={!!swipeOut}
      data-swiping={swiping}
      data-testid={item.testId}
      data-type={type}
      data-visible={visible}
      data-x-position={xPosition}
      data-y-position={yPosition}
      onPointerCancel={onPointerUp}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      ref={toastRef}
      style={{
        ...placement,
        pointerEvents: visible ? undefined : "none",
        zIndex: props.count - index,
        ...surface,
        ...props.style,
        ...item.style,
      }}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: each toast takes focus, so Tab and Alt+T reach it and its buttons.
      tabIndex={0}
    >
      {closeButton && !jsx && !loading ? (
        <button
          aria-label={closeButtonAriaLabel}
          className={cn(
            "absolute start-0 top-0 z-1 flex size-5 -translate-x-[35%] -translate-y-[35%] cursor-pointer items-center justify-center rounded-full border bg-popover p-0 text-popover-foreground outline-none transition-[opacity,background-color,border-color] duration-200 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 rtl:translate-x-[35%] [&_svg]:size-3",
            classNames?.closeButton,
            item.classNames?.closeButton
          )}
          data-close-button=""
          data-disabled={loading}
          onClick={onClose}
          type="button"
        >
          {icons?.close ?? <XIcon aria-hidden="true" />}
        </button>
      ) : null}
      {icon === undefined || icon === null ? null : (
        <div
          className={cn(
            "relative -ms-[3px] me-1 flex size-4 shrink-0 items-center justify-start *:shrink-0 [&_svg]:-ms-px",
            classNames?.icon,
            item.classNames?.icon
          )}
          data-icon=""
        >
          {icon}
        </div>
      )}
      <div
        className={cn(
          styled && "flex min-w-0 flex-1 flex-col gap-0.5",
          classNames?.content,
          item.classNames?.content
        )}
        data-content=""
      >
        <div
          className={cn(
            styled && "font-medium leading-normal",
            classNames?.title,
            item.classNames?.title
          )}
          data-title=""
        >
          {jsx ?? show(title)}
        </div>
        {description ? (
          <div
            className={cn(
              styled && "font-normal leading-[1.4] opacity-80",
              props.descriptionClassName,
              item.descriptionClassName,
              classNames?.description,
              item.classNames?.description
            )}
            data-description=""
          >
            {show(description)}
          </div>
        ) : null}
      </div>
      <SonnerButton
        button={cancel}
        className={cn(classNames?.cancelButton, item.classNames?.cancelButton)}
        kind="cancel"
        onClick={onCancel}
        style={item.cancelButtonStyle ?? props.cancelButtonStyle}
        styled={styled}
      />
      <SonnerButton
        button={action}
        className={cn(classNames?.actionButton, item.classNames?.actionButton)}
        kind="action"
        onClick={onAction}
        style={item.actionButtonStyle ?? props.actionButtonStyle}
        styled={styled}
      />
    </li>
  );
};

/** What every toast takes from its `Toaster`. */
export interface ToastOptions {
  actionButtonStyle?: React.CSSProperties;
  cancelButtonStyle?: React.CSSProperties;
  /** Classes for every toast. */
  className?: string;
  /** Classes for each part of every toast, and for each type. */
  classNames?: ToastClassnames;
  /** Whether every toast has a close button. */
  closeButton?: boolean;
  /** Names the close button. */
  closeButtonAriaLabel?: string;
  descriptionClassName?: string;
  /** How long every toast shows, in ms, over the `Toaster`'s `duration`. */
  duration?: number;
  /** Styles for every toast. */
  style?: React.CSSProperties;
  /** Leaves every toast without its look, for your own classes. */
  unstyled?: boolean;
}

export interface ToasterProps {
  /**
   * Classes for the list the toasts stack in.
   *
   * @default undefined
   */
  className?: string;
  /**
   * Whether every toast has a close button.
   *
   * @default false
   */
  closeButton?: boolean;
  /**
   * The region's name for screen readers, before the hotkey.
   *
   * @default "Notifications"
   */
  containerAriaLabel?: string;
  /**
   * The region's whole name for screen readers, in place of the name and the hotkey.
   *
   * @default undefined
   */
  customAriaLabel?: string;
  /**
   * The writing direction of the stack: the page's when unset.
   *
   * @default undefined
   */
  dir?: "rtl" | "ltr" | "auto";
  /**
   * How long a toast shows, in ms, unless it says.
   *
   * @default 4000
   */
  duration?: number;
  /**
   * Whether the stack stays spread out, rather than only while the pointer
   * is on it.
   *
   * @default false
   */
  expand?: boolean;
  /**
   * The space between the toasts once spread out, in px.
   *
   * @default 14
   */
  gap?: number;
  /**
   * The keys that spread the stack out and move focus into it.
   *
   * @default ["altKey", "KeyT"]
   */
  hotkey?: string[];
  /**
   * Replaces the type icons, one type at a time.
   *
   * @default undefined
   */
  icons?: ToastIcons;
  /**
   * Shows only the toasts sent here with `toasterId`, for a second region.
   *
   * @default undefined
   */
  id?: string;
  /**
   * Swaps the toasts' background and text colors.
   *
   * @default false
   */
  invert?: boolean;
  /**
   * The space from the screen's edges on small screens.
   *
   * @default "16px"
   */
  mobileOffset?: Offset;
  /**
   * The space from the screen's edges.
   *
   * @default "24px"
   */
  offset?: Offset;
  /**
   * Where the toasts stack.
   *
   * @default "bottom-right"
   */
  position?: Position;
  /**
   * Tints each typed toast with its color from the theme.
   *
   * @default false
   */
  richColors?: boolean;
  /**
   * Styles for the list the toasts stack in.
   *
   * @default undefined
   */
  style?: React.CSSProperties;
  /**
   * The swipes that dismiss a toast: toward its edge and its side when unset.
   *
   * @default undefined
   */
  swipeDirections?: SwipeDirection[];
  /**
   * Kept for the `sonner` package's API: the toasts take the theme's colors,
   * so they follow the page's `dark` class. `dark` keeps them dark.
   *
   * @default undefined
   */
  theme?: "light" | "dark" | "system";
  /**
   * The toaster it shows, from `createToaster`: there's one queue, so it's
   * the same one anyway.
   *
   * @default undefined
   */
  toaster?: ReturnType<typeof createToaster>;
  /**
   * What every toast takes: classes, styles, a duration, a close button.
   *
   * @default undefined
   */
  toastOptions?: ToastOptions;
  /**
   * How many toasts show at once in the stack.
   *
   * @default 3
   */
  visibleToasts?: number;
}

/**
 * Shows the toasts: mount it once, near the root, then call `toast()` from
 * anywhere. Every toast without a `position` of its own stacks at
 * `position`; one with its own opens a stack there.
 */
export const Toaster = (props: ToasterProps) => {
  const {
    className,
    closeButton = false,
    containerAriaLabel = "Notifications",
    customAriaLabel,
    dir,
    duration,
    expand,
    gap = GAP,
    hotkey = ["altKey", "KeyT"],
    icons,
    id,
    invert,
    mobileOffset,
    offset,
    position = "bottom-right",
    richColors,
    style,
    swipeDirections,
    theme,
    toastOptions,
    visibleToasts = VISIBLE_TOASTS,
  } = props;
  const [toasts, setToasts] = useState<ToastT[]>([]);
  const [heights, setHeights] = useState<HeightT[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [documentHidden, setDocumentHidden] = useState(false);
  const [direction, setDirection] = useState<string>("ltr");
  const listRef = useRef<HTMLOListElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const focusWithin = useRef(false);
  const hotkeyLabel = hotkey
    .join("+")
    .replace(/Key/g, "")
    .replace(/Digit/g, "");

  const shown = useMemo(
    () =>
      toasts.filter((item) => (id ? item.toasterId === id : !item.toasterId)),
    [toasts, id]
  );
  const positions = useMemo(
    () =>
      Array.from(
        new Set<Position>([
          position,
          ...shown.flatMap((item) => (item.position ? [item.position] : [])),
        ])
      ),
    [shown, position]
  );

  const removeToast = useCallback((gone: ToastT) => {
    setToasts((current) => {
      if (!current.find((item) => item.id === gone.id)?.delete) {
        dismiss(gone.id);
      }
      return current.filter((item) => item.id !== gone.id);
    });
  }, []);

  useEffect(
    () =>
      subscribe((data) => {
        if ("dismiss" in data && data.dismiss) {
          requestAnimationFrame(() => {
            setToasts((current) =>
              current.map((item) =>
                item.id === data.id ? { ...item, delete: true } : item
              )
            );
          });
          return;
        }
        const next = data as ToastT;
        // A task apart from the call, so each new toast mounts on its own
        // and slides in.
        window.setTimeout(() => {
          setToasts((current) => {
            const index = current.findIndex((item) => item.id === next.id);
            if (index === -1) {
              return [next, ...current];
            }
            return current.map((item, at) =>
              at === index ? { ...item, ...next } : item
            );
          });
        });
      }),
    []
  );

  useEffect(() => {
    const update = () => setDocumentHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    setDirection(dir && dir !== "auto" ? dir : documentDirection());
  }, [dir]);

  // One toast, or none, has nothing to spread.
  useEffect(() => {
    if (toasts.length <= 1) {
      setExpanded(false);
    }
  }, [toasts]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const pressed =
        hotkey.length > 0 &&
        hotkey.every(
          (key) =>
            (event as unknown as Record<string, unknown>)[key] === true ||
            event.code === key
        );
      if (pressed) {
        setExpanded(true);
        listRef.current?.focus();
      }
      const list = listRef.current;
      if (
        event.code === "Escape" &&
        list &&
        (document.activeElement === list ||
          list.contains(document.activeElement))
      ) {
        setExpanded(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [hotkey]);

  // Focus goes back to where it was once the stack lets it go.
  useEffect(
    () => () => {
      if (lastFocused.current) {
        lastFocused.current.focus({ preventScroll: true });
        lastFocused.current = null;
        focusWithin.current = false;
      }
    },
    []
  );

  const isNotDismissible = (target: EventTarget) =>
    target instanceof HTMLElement && target.dataset.dismissible === "false";

  return (
    <section
      aria-atomic="false"
      aria-label={customAriaLabel ?? `${containerAriaLabel} ${hotkeyLabel}`}
      aria-live="polite"
      aria-relevant="additions text"
      // React Aria's modals leave it out of what they hide, so toasts stay readable.
      data-react-aria-top-layer="true"
      data-slot="toaster"
      tabIndex={-1}
    >
      {shown.length > 0
        ? positions.map((place, index) => {
            const [yPosition, xPosition] = place.split("-");
            const placed = shown.filter((item) =>
              item.position ? item.position === place : index === 0
            );
            const placedHeights = heights.filter(
              (height) => height.position === place
            );
            return (
              // biome-ignore lint/a11y/noNoninteractiveElementInteractions: the pointer on the stack spreads it out and pauses its timers, as Sonner's does.
              <ol
                className={cn(
                  "toaster group fixed z-[999999999] m-0 box-border w-(--width) list-none p-0 outline-none transition-transform duration-400",
                  xPosition === "right" && "right-(--offset-right)",
                  xPosition === "left" && "left-(--offset-left)",
                  xPosition === "center" && "left-1/2 -translate-x-1/2",
                  yPosition === "top"
                    ? "top-(--offset-top) max-[600px]:top-(--mobile-offset-top)"
                    : "bottom-(--offset-bottom) max-[600px]:bottom-(--mobile-offset-bottom)",
                  "max-[600px]:right-(--mobile-offset-right) max-[600px]:left-(--mobile-offset-left) max-[600px]:w-full max-[600px]:translate-x-0 max-[600px]:rtl:left-[calc(var(--mobile-offset-left)*-1)]",
                  theme === "dark" && "dark",
                  className
                )}
                data-sonner-theme={theme}
                data-sonner-toaster=""
                data-x-position={xPosition}
                data-y-position={yPosition}
                dir={direction}
                key={place}
                onBlur={(event) => {
                  if (
                    focusWithin.current &&
                    !event.currentTarget.contains(event.relatedTarget as Node)
                  ) {
                    focusWithin.current = false;
                    if (lastFocused.current) {
                      lastFocused.current.focus({ preventScroll: true });
                      lastFocused.current = null;
                    }
                  }
                }}
                onFocus={(event) => {
                  if (isNotDismissible(event.target)) {
                    return;
                  }
                  if (!focusWithin.current) {
                    focusWithin.current = true;
                    lastFocused.current =
                      event.relatedTarget as HTMLElement | null;
                  }
                }}
                onMouseEnter={() => setExpanded(true)}
                onMouseLeave={() => {
                  // Not while a toast is held, as in a swipe.
                  if (!interacting) {
                    setExpanded(false);
                  }
                }}
                onMouseMove={() => setExpanded(true)}
                onPointerDown={(event) => {
                  if (!isNotDismissible(event.target)) {
                    setInteracting(true);
                  }
                }}
                onPointerUp={() => setInteracting(false)}
                ref={index === 0 ? listRef : undefined}
                style={
                  {
                    "--front-toast-height": `${placedHeights[0]?.height ?? 0}px`,
                    "--gap": `${gap}px`,
                    "--width": `${TOAST_WIDTH}px`,
                    ...style,
                    ...offsetStyle(offset, mobileOffset),
                  } as React.CSSProperties
                }
                tabIndex={-1}
              >
                {placed.map((item, at) => (
                  <SonnerToast
                    actionButtonStyle={toastOptions?.actionButtonStyle}
                    cancelButtonStyle={toastOptions?.cancelButtonStyle}
                    className={toastOptions?.className}
                    classNames={toastOptions?.classNames}
                    closeButton={toastOptions?.closeButton ?? closeButton}
                    closeButtonAriaLabel={toastOptions?.closeButtonAriaLabel}
                    count={placed.length}
                    defaultRichColors={richColors}
                    descriptionClassName={toastOptions?.descriptionClassName}
                    documentHidden={documentHidden}
                    duration={toastOptions?.duration ?? duration}
                    expandByDefault={expand}
                    expanded={expanded}
                    gap={gap}
                    heights={placedHeights}
                    icons={icons}
                    index={at}
                    interacting={interacting}
                    invert={invert}
                    key={item.id}
                    position={place}
                    removeToast={removeToast}
                    setHeights={setHeights}
                    style={toastOptions?.style}
                    swipeDirections={swipeDirections}
                    toast={item}
                    unstyled={toastOptions?.unstyled}
                    visibleToasts={visibleToasts}
                  />
                ))}
              </ol>
            );
          })
        : null}
    </section>
  );
};
