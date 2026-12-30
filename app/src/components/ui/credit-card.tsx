"use client";

import {
  type ComponentProps,
  type CSSProperties,
  createContext,
  type KeyboardEvent,
  type PointerEvent,
  useContext,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { createPolymorphic } from "@/lib/as-child";

const ark = {
  div: createPolymorphic("div"),
};

type CreditCardNetworkType = "amex" | "mastercard" | "visa";

interface CreditCardFlipContextValue {
  flipped: boolean;
}

/** Set by `CreditCardFlipper`: which face is showing. */
const CreditCardFlipContext = createContext<CreditCardFlipContextValue | null>(
  null
);

/** The card's own surface: dark in the light theme, raised in the dark one. */
const FACE_CLASS = cn(
  "backface-hidden absolute inset-0 overflow-hidden rounded-[4.5cqw]",
  "bg-foreground text-background shadow-sm"
);

/** The face's padding as a CSS variable: a number is pixels. */
const safeAreaStyle = (safeArea: number | string | undefined) =>
  ({
    "--credit-card-safe-area":
      typeof safeArea === "number" ? `${safeArea}px` : safeArea,
  }) as CSSProperties;

/** Whether a key presses a button: Enter or Space. */
const isPressKey = (key: string) => key === "Enter" || key === " ";

export const CreditCard = (props: ComponentProps<typeof ark.div>) => {
  const { className, ...rest } = props;

  return (
    <ark.div
      className={cn(
        "@container/credit-card perspective-distant relative aspect-[85.6/53.98] w-full max-w-96 select-none",
        className
      )}
      data-slot="credit-card"
      {...rest}
    />
  );
};

interface CreditCardFlipperProps
  extends Omit<ComponentProps<"div">, "onPointerEnter" | "onPointerLeave"> {
  /** The face to start on when uncontrolled: `true` shows the back. */
  defaultFlipped?: boolean;
  /** Whether the back is showing (controlled). */
  flipped?: boolean;
  /** Called with the new side whenever it would flip. */
  onFlippedChange?: (flipped: boolean) => void;
  /**
   * What flips the card. `hover` turns it while a mouse is over it, and a
   * tap, a click, Enter or Space toggles it; `click` only toggles.
   *
   * @default "hover"
   */
  trigger?: "click" | "hover";
}

export const CreditCardFlipper = (props: CreditCardFlipperProps) => {
  const {
    className,
    children,
    defaultFlipped = false,
    flipped,
    onClick,
    onFlippedChange,
    onKeyDown,
    trigger = "hover",
    ...rest
  } = props;
  const [ownFlipped, setOwnFlipped] = useState(defaultFlipped);
  const isFlipped = flipped ?? ownFlipped;

  const setFlipped = (next: boolean) => {
    if (next === isFlipped) {
      return;
    }
    setOwnFlipped(next);
    onFlippedChange?.(next);
  };

  const handlePointer = (
    event: PointerEvent<HTMLDivElement>,
    next: boolean
  ) => {
    if (trigger === "hover" && event.pointerType === "mouse") {
      setFlipped(next);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (isPressKey(event.key)) {
      event.preventDefault();
      // A held key repeats its keydown: one turn per press.
      if (!event.repeat) {
        setFlipped(!isFlipped);
      }
    }
  };

  return (
    <CreditCardFlipContext.Provider value={{ flipped: isFlipped }}>
      {/* biome-ignore lint/a11y/useSemanticElements: a <button> can't hold the card's faces, which are blocks. */}
      <div
        aria-pressed={isFlipped}
        className={cn(
          "transform-3d relative size-full cursor-pointer rounded-[4.5cqw] outline-none",
          "transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          "focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "data-flipped:-rotate-y-180 rtl:data-flipped:rotate-y-180",
          className
        )}
        data-flipped={isFlipped ? "" : undefined}
        data-slot="credit-card-flipper"
        onClick={(event) => {
          onClick?.(event);
          setFlipped(!isFlipped);
        }}
        onKeyDown={handleKeyDown}
        onPointerEnter={(event) => handlePointer(event, true)}
        onPointerLeave={(event) => handlePointer(event, false)}
        role="button"
        tabIndex={0}
        {...rest}
      >
        {children}
      </div>
    </CreditCardFlipContext.Provider>
  );
};

interface CreditCardFaceProps extends ComponentProps<"div"> {
  /**
   * The space kept clear inside the edge, as real cards keep it: pixels,
   * or any CSS length.
   *
   * @default "6cqw"
   */
  safeArea?: number | string;
}

export const CreditCardFront = (props: CreditCardFaceProps) => {
  const { className, children, safeArea, style, ...rest } = props;
  const flip = useContext(CreditCardFlipContext);

  return (
    <div
      aria-hidden={flip?.flipped ? true : undefined}
      className={cn(FACE_CLASS, className)}
      data-slot="credit-card-front"
      style={{ ...safeAreaStyle(safeArea), ...style }}
      {...rest}
    >
      <div
        className="absolute inset-[var(--credit-card-safe-area,6cqw)]"
        data-slot="credit-card-safe-area"
      >
        {children}
      </div>
    </div>
  );
};

export const CreditCardBack = (props: CreditCardFaceProps) => {
  const { className, children, safeArea, style, ...rest } = props;
  const flip = useContext(CreditCardFlipContext);

  return (
    <div
      aria-hidden={flip?.flipped === false ? true : undefined}
      className={cn(FACE_CLASS, flip ? "rotate-y-180" : undefined, className)}
      data-slot="credit-card-back"
      style={{ ...safeAreaStyle(safeArea), ...style }}
      {...rest}
    >
      <div
        className="absolute inset-[var(--credit-card-safe-area,6cqw)]"
        data-slot="credit-card-safe-area"
      >
        {children}
      </div>
    </div>
  );
};

export const CreditCardChip = (props: ComponentProps<"svg">) => {
  const { className, ...rest } = props;

  return (
    <svg
      aria-hidden="true"
      className={cn(
        "absolute start-0 top-1/2 w-[13cqw] -translate-y-1/2",
        className
      )}
      data-slot="credit-card-chip"
      fill="none"
      viewBox="0 0 44 34"
      {...rest}
    >
      <rect
        fill="currentColor"
        fillOpacity="0.3"
        height="33"
        rx="6"
        stroke="currentColor"
        strokeOpacity="0.45"
        width="43"
        x="0.5"
        y="0.5"
      />
      <path
        d="M15 1v32M29 1v32M1 12h14M1 22h14M29 12h14M29 22h14"
        stroke="currentColor"
        strokeOpacity="0.45"
      />
      <rect
        fill="currentColor"
        fillOpacity="0.18"
        height="14"
        rx="3"
        stroke="currentColor"
        strokeOpacity="0.45"
        width="14"
        x="15"
        y="10"
      />
    </svg>
  );
};

export const CreditCardLogo = (props: ComponentProps<"div">) => {
  const { className, ...rest } = props;

  return (
    <div
      className={cn(
        "absolute end-0 top-0 flex size-[11cqw] items-center justify-center [&_svg]:size-full",
        className
      )}
      data-slot="credit-card-logo"
      {...rest}
    />
  );
};

/** The networks' names, as a screen reader says them. */
const NETWORK_NAMES: Record<CreditCardNetworkType, string> = {
  amex: "American Express",
  mastercard: "Mastercard",
  visa: "Visa",
};

interface CreditCardNetworkProps extends ComponentProps<"div"> {
  /**
   * The card network, drawn as a simple mark in the card's own color and
   * named for screen readers. Children replace the mark with your own artwork.
   *
   * @default "visa"
   */
  type?: CreditCardNetworkType;
}

export const CreditCardNetwork = (props: CreditCardNetworkProps) => {
  const { className, children, type = "visa", ...rest } = props;

  return (
    <div
      aria-label={NETWORK_NAMES[type]}
      className={cn(
        "absolute end-0 bottom-0 flex h-[7cqw] items-center justify-end font-sans leading-none",
        className
      )}
      data-slot="credit-card-network"
      data-type={type}
      role="img"
      {...rest}
    >
      {children ?? (
        <>
          <span
            aria-hidden="true"
            className="in-data-[type=visa]:block hidden font-black text-[length:6.5cqw] italic tracking-tight"
          >
            VISA
          </span>
          <svg
            aria-hidden="true"
            className="in-data-[type=mastercard]:block hidden h-full"
            viewBox="0 0 36 24"
          >
            <circle
              cx="12"
              cy="12"
              fill="currentColor"
              fillOpacity="0.6"
              r="11"
            />
            <circle
              cx="24"
              cy="12"
              fill="currentColor"
              fillOpacity="0.6"
              r="11"
            />
          </svg>
          <span
            aria-hidden="true"
            className="in-data-[type=amex]:block hidden rounded-[1cqw] border-[0.4cqw] border-current px-[1.2cqw] py-[0.8cqw] font-bold text-[length:3.6cqw] tracking-wider"
          >
            AMEX
          </span>
        </>
      )}
    </div>
  );
};

export const CreditCardMagStripe = (props: ComponentProps<"div">) => {
  const { className, ...rest } = props;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "absolute inset-x-[calc(var(--credit-card-safe-area,6cqw)*-1)] top-0 h-[28%] bg-current/25",
        className
      )}
      data-slot="credit-card-mag-stripe"
      {...rest}
    />
  );
};

export const CreditCardNumber = (props: ComponentProps<"p">) => {
  const { className, ...rest } = props;

  return (
    <p
      className={cn(
        "w-fit max-w-full font-mono text-[length:6cqw] tabular-nums leading-none tracking-wide",
        className
      )}
      data-slot="credit-card-number"
      dir="ltr"
      {...rest}
    />
  );
};

export const CreditCardName = (props: ComponentProps<"p">) => {
  const { className, ...rest } = props;

  return (
    <p
      className={cn(
        "truncate font-semibold text-[length:3.8cqw] uppercase leading-none tracking-wide",
        className
      )}
      data-slot="credit-card-name"
      {...rest}
    />
  );
};

export const CreditCardExpiry = (props: ComponentProps<"p">) => {
  const { className, ...rest } = props;

  return (
    <p
      className={cn(
        "w-fit font-mono text-[length:3.8cqw] tabular-nums leading-none",
        className
      )}
      data-slot="credit-card-expiry"
      dir="ltr"
      {...rest}
    />
  );
};

export const CreditCardCvv = (props: ComponentProps<"p">) => {
  const { className, ...rest } = props;

  return (
    <p
      className={cn(
        "w-fit font-mono text-[length:3.8cqw] italic tabular-nums leading-none",
        className
      )}
      data-slot="credit-card-cvv"
      dir="ltr"
      {...rest}
    />
  );
};
