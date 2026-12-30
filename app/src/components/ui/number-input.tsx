"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import {
  type ChangeEvent,
  type ComponentProps,
  createContext,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";

interface NumberStore {
  allowMouseWheel: boolean;
  commit: (next: number | null) => void;
  disabled?: boolean;
  formatOptions?: Intl.NumberFormatOptions;
  formatted: string;
  inputId?: string;
  inputRef: RefObject<HTMLInputElement | null>;
  invalid: boolean;
  max?: number;
  min?: number;
  readOnly?: boolean;
  setInputId: (id: string | undefined) => void;
  step: number;
  stepBy: (count: number) => void;
  value: number | null;
}

const NumberInputContext = createContext<NumberStore | null>(null);

const useStore = () => {
  const store = useContext(NumberInputContext);
  if (!store) {
    throw new Error("Number input parts must be inside NumberInput.");
  }
  return store;
};

const stepperClassName = cn(
  buttonVariants({ variant: "ghost" }),
  "relative h-8 in-data-[size=lg]:h-9 in-data-[size=sm]:h-7",
  "rounded-none",
  "pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11"
);

const toNumber = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const next = typeof value === "number" ? value : Number(value);
  return Number.isNaN(next) ? null : next;
};

const toStringValue = (value: number | null) =>
  value === null ? "" : String(value);

const clamp = (value: number, min?: number, max?: number) => {
  let next = value;
  if (min !== undefined) {
    next = Math.max(min, next);
  }
  if (max !== undefined) {
    next = Math.min(max, next);
  }
  return next;
};

const decimalPlaces = (value: number) =>
  value.toString().split(".")[1]?.length ?? 0;

const roundToStep = (value: number, step: number) => {
  const stepped = Math.round(value / step) * step;
  return Number(stepped.toFixed(decimalPlaces(step)));
};

/** `value` moved by `count` steps, without floating-point noise (0.1 + 0.2). */
const addSteps = (value: number, step: number, count: number) =>
  Number(
    (value + step * count).toFixed(
      Math.max(decimalPlaces(value), decimalPlaces(step))
    )
  );

/**
 * The decimal separator of the text the field shows: the locale's when
 * `formatOptions` formats it with `Intl.NumberFormat`, a dot otherwise.
 */
const decimalSeparator = (formatOptions?: Intl.NumberFormatOptions) =>
  formatOptions
    ? (new Intl.NumberFormat()
        .formatToParts(1.1)
        .find((part) => part.type === "decimal")?.value ?? ".")
    : ".";

/**
 * Whether every character of typed text can be part of a number as the
 * field shows it: digits, a minus sign, the decimal separator, and with
 * `formatOptions` whatever the format adds (currency, percent, grouping).
 */
const isNumberText = (
  text: string,
  formatOptions?: Intl.NumberFormatOptions
) => {
  const allowed = new Set([
    // Both minus signs: the hyphen people type and U+2212, which some
    // locales format with.
    ..."0123456789-−",
    decimalSeparator(formatOptions),
    ...(formatOptions
      ? new Intl.NumberFormat(undefined, formatOptions).format(-1_234_567.891)
      : ""),
  ]);
  return [...text].every((character) => allowed.has(character));
};

/** The number in the text, or `NaN` while it holds no digit to read. */
const parseNumber = (
  text: string,
  formatOptions?: Intl.NumberFormatOptions
) => {
  const decimal = decimalSeparator(formatOptions);
  const plain = text
    .replaceAll("−", "-")
    .replace(new RegExp(`[^0-9${decimal}-]`, "g"), "")
    .replace(decimal, ".");
  const parsed = /\d/.test(plain) ? Number(plain) : Number.NaN;
  // A percent field shows 0.25 as 25%, so 25 typed means 0.25.
  return formatOptions?.style === "percent" ? parsed / 100 : parsed;
};

interface NumberInputProps
  extends Omit<ComponentProps<"div">, "defaultValue" | "onChange"> {
  allowMouseWheel?: boolean;
  defaultValue?: number | string | null;
  disabled?: boolean;
  formatOptions?: Intl.NumberFormatOptions;
  invalid?: boolean;
  max?: number;
  min?: number;
  /**
   * Runs when the value changes: `value` as text (`""` while empty) and
   * `valueAsNumber`, the number itself (`null` while empty).
   */
  onValueChange?: (details: {
    value: string;
    valueAsNumber: number | null;
  }) => void;
  readOnly?: boolean;
  size?: "sm" | "md" | "lg";
  /**
   * How far a button, an arrow key or the wheel moves the value. When set,
   * a typed or stepped value is also rounded to a multiple of it.
   *
   * @default 1
   */
  step?: number;
  /** The value: a number, its text, or `null` (and `""`) while empty. */
  value?: number | string | null;
}

export const NumberInput = (props: NumberInputProps) => {
  const {
    allowMouseWheel = false,
    className,
    defaultValue,
    disabled,
    formatOptions,
    invalid = false,
    max,
    min,
    onValueChange,
    readOnly,
    size = "md",
    step: stepProp,
    value,
    ...rest
  } = props;
  const step = stepProp ?? 1;
  const controlled = value !== undefined;
  const [uncontrolled, setUncontrolled] = useState(() =>
    toNumber(defaultValue)
  );
  const [inputId, setInputId] = useState<string>();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const current = controlled ? toNumber(value) : uncontrolled;
  const commit = useCallback(
    (next: number | null) => {
      let resolved = next;
      if (resolved !== null) {
        resolved = clamp(
          stepProp === undefined ? resolved : roundToStep(resolved, stepProp),
          min,
          max
        );
      }
      if (resolved === current) {
        return;
      }
      if (!controlled) {
        setUncontrolled(resolved);
      }
      onValueChange?.({
        value: toStringValue(resolved),
        valueAsNumber: resolved,
      });
    },
    [controlled, current, max, min, onValueChange, stepProp]
  );
  const stepBy = useCallback(
    (count: number) => {
      commit(addSteps(current ?? 0, step, count));
    },
    [commit, current, step]
  );
  const formatted =
    formatOptions && current !== null
      ? new Intl.NumberFormat(undefined, formatOptions).format(current)
      : toStringValue(current);

  return (
    <NumberInputContext.Provider
      value={{
        allowMouseWheel,
        commit,
        disabled,
        formatOptions,
        formatted,
        inputId,
        inputRef,
        invalid,
        max,
        min,
        readOnly,
        setInputId,
        step,
        stepBy,
        value: current,
      }}
    >
      <div
        className={cn(
          "group/number-field",
          "flex w-full flex-col items-start gap-2",
          "has-data-[slot=number-field-increment]:has-data-[slot=number-field-decrement]:**:data-[slot=number-field-input]:text-center",
          className
        )}
        data-disabled={disabled || undefined}
        data-invalid={invalid || undefined}
        data-size={size}
        data-slot="number-field"
        {...rest}
      />
    </NumberInputContext.Provider>
  );
};

export const NumberInputGroup = (props: ComponentProps<"div">) => {
  const { className, ...rest } = props;
  const store = useStore();

  return (
    <div
      className={cn(
        "relative",
        "w-full",
        "flex justify-between",
        "bg-transparent dark:bg-input/30",
        "text-base",
        "rounded-lg border border-input shadow-xs/5 ring-ring/32",
        "transition-shadow",
        "focus-within:border-primary focus-within:ring-[3px] focus-within:ring-ring/32",
        "data-disabled:pointer-events-none data-disabled:opacity-64",
        "in-data-invalid:border-destructive in-data-invalid:ring-[3px] in-data-invalid:ring-destructive/24",
        "motion-reduce:transition-none!",
        className
      )}
      data-disabled={store.disabled || undefined}
      data-slot="number-field-group"
      {...rest}
    />
  );
};

/**
 * A mouse press on a step button keeps focus in the input, where the arrow
 * keys and the wheel work, instead of on the button, which leaves the tab
 * order and is disabled at either end.
 */
const useStepperPointerDown = (
  onPointerDown?: (event: PointerEvent<HTMLButtonElement>) => void
) => {
  const store = useStore();

  return (event: PointerEvent<HTMLButtonElement>) => {
    onPointerDown?.(event);
    if (event.defaultPrevented || event.pointerType !== "mouse") {
      return;
    }
    event.preventDefault();
    store.inputRef.current?.focus();
  };
};

export const NumberInputDecrement = (props: ComponentProps<"button">) => {
  const { className, children, onClick, onPointerDown, ...rest } = props;
  const store = useStore();
  const handlePointerDown = useStepperPointerDown(onPointerDown);
  const atMin =
    store.min !== undefined && store.value !== null && store.value <= store.min;
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (store.disabled || store.readOnly) {
      return;
    }
    store.stepBy(-1);
  };

  return (
    <button
      aria-controls={store.inputId}
      aria-label="Decrement"
      className={cn(
        stepperClassName,
        "rounded-s-[calc(var(--radius-lg)+1px)]",
        className
      )}
      data-slot="number-field-decrement"
      disabled={store.disabled || store.readOnly || atMin}
      tabIndex={-1}
      type="button"
      {...rest}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
    >
      {children ?? <MinusIcon aria-hidden />}
    </button>
  );
};

export const NumberInputIncrement = (props: ComponentProps<"button">) => {
  const { className, children, onClick, onPointerDown, ...rest } = props;
  const store = useStore();
  const handlePointerDown = useStepperPointerDown(onPointerDown);
  const atMax =
    store.max !== undefined && store.value !== null && store.value >= store.max;
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (store.disabled || store.readOnly) {
      return;
    }
    store.stepBy(1);
  };

  return (
    <button
      aria-controls={store.inputId}
      aria-label="Increment"
      className={cn(
        stepperClassName,
        "rounded-e-[calc(var(--radius-lg)+1px)]",
        className
      )}
      data-slot="number-field-increment"
      disabled={store.disabled || store.readOnly || atMax}
      tabIndex={-1}
      type="button"
      {...rest}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
    >
      {children ?? <PlusIcon aria-hidden />}
    </button>
  );
};

export const NumberInputInput = (props: ComponentProps<"input">) => {
  const { className, id, onBlur, onChange, onKeyDown, ref, ...rest } = props;
  const store = useStore();
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  // What someone is typing, shown as typed until the field loses focus;
  // `null` shows the value, formatted.
  const [draft, setDraft] = useState<string | null>(null);
  const {
    allowMouseWheel,
    disabled,
    formatOptions,
    inputRef,
    readOnly,
    setInputId,
    stepBy,
  } = store;

  useEffect(() => {
    setInputId(inputId);
    return () => setInputId(undefined);
  }, [inputId, setInputId]);

  // A native listener: React's own wheel listener is passive, so it can't
  // stop the page from scrolling under the field.
  useEffect(() => {
    const input = inputRef.current;
    if (!(input && allowMouseWheel) || disabled || readOnly) {
      return;
    }
    const handleWheel = (event: WheelEvent) => {
      if (
        event.ctrlKey ||
        event.deltaY === 0 ||
        input.ownerDocument.activeElement !== input
      ) {
        return;
      }
      event.preventDefault();
      setDraft(null);
      stepBy(event.deltaY < 0 ? 1 : -1);
    };
    input.addEventListener("wheel", handleWheel, { passive: false });
    return () => input.removeEventListener("wheel", handleWheel);
  }, [allowMouseWheel, disabled, inputRef, readOnly, stepBy]);

  const setRef = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [inputRef, ref]
  );

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange?.(event);
    const text = event.target.value;
    // Text that can't be a number is refused, and the field keeps what it had.
    if (!isNumberText(text, formatOptions)) {
      return;
    }
    setDraft(text);
    if (text.trim() === "") {
      store.commit(null);
      return;
    }
    const parsed = parseNumber(text, formatOptions);
    if (!Number.isNaN(parsed)) {
      store.commit(parsed);
    }
  };
  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    onBlur?.(event);
    setDraft(null);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || disabled || readOnly) {
      return;
    }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      setDraft(null);
      stepBy((event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1));
      return;
    }
    // Home and End jump to a limit when there is one, and move the caret
    // when there isn't.
    let limit: number | undefined;
    if (event.key === "Home") {
      limit = store.min;
    } else if (event.key === "End") {
      limit = store.max;
    }
    if (limit !== undefined) {
      event.preventDefault();
      setDraft(null);
      store.commit(limit);
    } else if (event.key === "Enter") {
      setDraft(null);
    }
  };

  return (
    <input
      aria-invalid={store.invalid || undefined}
      aria-roledescription="Number field"
      className={cn(
        "outline-none dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 disabled:bg-input/50 dark:disabled:bg-input/80 h-8 rounded-lg border bg-transparent px-2.5 py-1 text-base transition-colors file:h-6 file:text-sm file:font-medium focus-visible:ring-3 aria-invalid:ring-3 md:text-sm w-full min-w-0 grow placeholder:text-muted-foreground",
        "h-8 in-data-[size=lg]:h-9 in-data-[size=sm]:h-7",
        "tabular-nums",
        "border-0 bg-transparent shadow-none outline-none ring-0",
        "focus-visible:ring-0",
        className
      )}
      data-slot="number-field-input"
      disabled={disabled}
      id={inputId}
      inputMode="decimal"
      readOnly={readOnly}
      ref={setRef}
      value={draft ?? store.formatted}
      {...rest}
      onBlur={handleBlur}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
    />
  );
};

export const NumberInputScrubber = (props: ComponentProps<"span">) => {
  const { className, children, ...rest } = props;
  const store = useStore();
  const origin = useRef<{ value: number; x: number } | null>(null);
  const handlePointerDown = (event: PointerEvent<HTMLSpanElement>) => {
    if (store.value === null || store.disabled || store.readOnly) {
      return;
    }
    origin.current = { value: store.value, x: event.clientX };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const handlePointerMove = (event: PointerEvent<HTMLSpanElement>) => {
    if (!origin.current) {
      return;
    }
    const delta = Math.round((event.clientX - origin.current.x) / 8);
    store.commit(addSteps(origin.current.value, store.step, delta));
  };
  const handlePointerUp = () => {
    origin.current = null;
  };

  return (
    <span
      className={cn("flex cursor-ew-resize", className)}
      data-slot="number-field-scrubber"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      {...rest}
    >
      <FieldLabel htmlFor={store.inputId}>{children}</FieldLabel>
    </span>
  );
};
