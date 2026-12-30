"use client";

import { ark } from "@ark-ui/react/factory";
import { Presence, type PresenceProps } from "@ark-ui/react/presence";
import React from "react";
import { tv } from "tailwind-variants";
import { cn } from "@/lib/utils";

interface HintContextValue {
  /**
   * The id of the hint.
   *
   * @default "React.useId()"
   */
  id: string;
  /**
   * Whether the hint is visible.
   */
  isVisible: boolean;
  /**
   * The positioning of the hint.
   */
  positioning: {
    /**
     * The gutter from the trigger in pixels.
     *
     * @default '10px'
     */
    gutter?: string;
    /**
     * The placement of the hint relative to the trigger.
     *
     * @default "top"
     */
    placement?: "top" | "bottom" | "left" | "right";
  };
  /**
   * Set the visibility of the hint.
   */
  setIsVisible: (value: boolean) => void;
}

interface HintProps extends React.ComponentProps<typeof ark.div> {
  /**
   * Initial open state when uncontrolled.
   *
   * @default false
   */
  defaultOpen?: boolean;
  /**
   * Called when the open state should change (hover/focus or programmatic updates).
   */
  onOpenChange?: (open: boolean) => void;
  /**
   * Controlled open state. When set, `defaultOpen` is ignored.
   */
  open?: boolean;
  /**
   * Placement and gutter of the hint.
   */
  positioning?: HintContextValue["positioning"];
}

const HintContext = React.createContext({} as HintContextValue);

const defaultPositioning = { gutter: "10px", placement: "top" } as const;

/**
 * Whether `target` is in the hint's trigger or its note. The two count as one
 * hover area, so the pointer can move from the trigger onto the note without
 * closing it (WCAG 1.4.13, content on hover or focus).
 */
const isOnHint = (target: EventTarget | null, id: string) =>
  target instanceof Element &&
  target.closest(`[id="${id}"], [aria-describedby~="${id}"]`) !== null;

export const Hint = (props: HintProps) => {
  const {
    positioning,
    className,
    children,
    defaultOpen = false,
    onOpenChange,
    open: openProp,
    style,
    ...rest
  } = props;

  const positioningValue = {
    ...defaultPositioning,
    ...positioning,
  };

  const hintId = `hint${React.useId()}`;

  const isControlled = openProp !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen);
  const isVisible = isControlled ? openProp : uncontrolledOpen;

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  // Escape dismisses the note without moving focus or the pointer
  // (WCAG 1.4.13, content on hover or focus).
  React.useEffect(() => {
    if (!isVisible) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) {
        return;
      }

      setOpen(false);
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isVisible, setOpen]);

  return (
    <HintContext.Provider
      value={{
        id: hintId,
        isVisible,
        positioning: positioningValue,
        setIsVisible: setOpen,
      }}
    >
      <ark.div
        className={cn("relative", className)}
        data-placement={positioningValue.placement}
        data-slot="hint"
        data-state={isVisible ? "open" : "closed"}
        style={
          {
            "--gutter": positioningValue.gutter,
            ...style,
          } as React.CSSProperties
        }
        {...rest}
      >
        {children}
      </ark.div>
    </HintContext.Provider>
  );
};

export const HintTrigger = (props: React.ComponentProps<typeof ark.button>) => {
  const {
    asChild,
    className,
    children,
    onBlur,
    onFocus,
    onMouseEnter,
    onMouseLeave,
    type = "button",
    ...rest
  } = props;

  const { isVisible, setIsVisible, id } = useHint();

  const handleBlur = (event: React.FocusEvent<HTMLButtonElement>) => {
    onBlur?.(event);
    setIsVisible(false);
  };

  const handleFocus = (event: React.FocusEvent<HTMLButtonElement>) => {
    onFocus?.(event);
    setIsVisible(true);
  };

  const handleMouseEnter = (event: React.MouseEvent<HTMLButtonElement>) => {
    onMouseEnter?.(event);
    setIsVisible(true);
  };

  const handleMouseLeave = (event: React.MouseEvent<HTMLButtonElement>) => {
    onMouseLeave?.(event);
    if (!isOnHint(event.relatedTarget, id)) {
      setIsVisible(false);
    }
  };

  return (
    <ark.button
      aria-describedby={id}
      asChild={asChild}
      className={className}
      data-slot="hint-trigger"
      data-state={isVisible ? "open" : "closed"}
      onBlur={handleBlur}
      onFocus={handleFocus}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      type={asChild ? undefined : type}
      {...rest}
    >
      {children}
    </ark.button>
  );
};

const hintContentVariants = tv({
  base: [
    "absolute z-50",
    "w-fit min-w-max",
    "px-3 py-1.5",
    "bg-foreground",
    "text-background text-xs",
    "rounded-lg shadow-md/5",
    "fade-in-0 zoom-in-[98%] animate-in",
    "data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[98%] data-[state=closed]:animate-out",
    "motion-reduce:animate-none!",
    // A box over the gutter, so the pointer crosses onto the note without
    // leaving it.
    "before:absolute",
  ],
  defaultVariants: {
    placement: "top",
  },
  variants: {
    /** The side of the trigger it's on. */
    placement: {
      bottom: [
        "inset-s-1/2 top-full -translate-x-1/2 rtl:translate-x-1/2",
        "mt-(--gutter)",
        "data-[state=open]:slide-in-from-top-5 origin-bottom",
        "before:inset-x-0 before:bottom-full before:h-(--gutter)",
      ],
      left: [
        "inset-e-full top-1/2 me-(--gutter) -translate-y-1/2",
        "me-(--gutter)",
        "data-[state=open]:slide-in-from-end-5 origin-start",
        "before:inset-y-0 before:start-full before:w-(--gutter)",
      ],
      right: [
        "inset-s-full top-1/2 ms-(--gutter) -translate-y-1/2",
        "ms-(--gutter)",
        "data-[state=open]:slide-in-from-start-5 origin-end",
        "before:inset-y-0 before:end-full before:w-(--gutter)",
      ],
      top: [
        "inset-s-1/2 bottom-full mb-(--gutter) -translate-x-1/2 rtl:translate-x-1/2",
        "mb-(--gutter)",
        "data-[state=open]:slide-in-from-bottom-5 origin-top",
        "before:inset-x-0 before:top-full before:h-(--gutter)",
      ],
    },
  },
});

interface HintContentProps
  extends React.ComponentProps<typeof ark.div>,
    Pick<PresenceProps, "lazyMount" | "unmountOnExit"> {}

export const HintContent = (props: HintContentProps) => {
  const {
    lazyMount = true,
    unmountOnExit = true,
    className,
    children,
    onMouseLeave,
    ...rest
  } = props;

  const { positioning, isVisible, id, setIsVisible } = useHint();

  const handleMouseLeave = (event: React.MouseEvent<HTMLDivElement>) => {
    onMouseLeave?.(event);
    if (!isOnHint(event.relatedTarget, id)) {
      setIsVisible(false);
    }
  };

  return (
    <Presence
      asChild
      lazyMount={lazyMount}
      present={isVisible}
      unmountOnExit={unmountOnExit}
    >
      <ark.div
        className={cn(
          hintContentVariants({ placement: positioning.placement }),
          className
        )}
        data-placement={positioning.placement}
        data-slot="hint-content"
        data-state={isVisible ? "open" : "closed"}
        id={id}
        onMouseLeave={handleMouseLeave}
        role="tooltip"
        {...rest}
      >
        {children}
        <HintArrow />
      </ark.div>
    </Presence>
  );
};

const hintArrowVariants = tv({
  base: "absolute rotate-225",
  variants: {
    /** The side of the trigger the hint is on, which the arrow points from. */
    placement: {
      bottom: ["inset-s-1/2 -top-0.5 -translate-x-1/2 rtl:translate-x-1/2"],
      left: ["-inset-e-0.5 top-1/2 -translate-y-1/2"],
      right: ["-inset-s-0.5 top-1/2 -translate-y-1/2"],
      top: ["inset-s-1/2 -bottom-0.5 -translate-x-1/2 rtl:translate-x-1/2"],
    },
  },
});

export const HintArrow = (props: React.ComponentProps<typeof ark.div>) => {
  const { className, ...rest } = props;

  const { positioning } = useHint();

  return (
    <ark.div
      className={cn(
        hintArrowVariants({ placement: positioning.placement }),
        className
      )}
      data-placement={positioning.placement}
      data-slot="hint-arrow"
      {...rest}
    >
      <ark.div className="size-2 bg-foreground" data-slot="hint-arrow-tip" />
    </ark.div>
  );
};

const useHint = () => {
  const context = React.useContext(HintContext);

  if (!context) {
    throw new Error("useHint must be used within a Hint");
  }

  return context;
};
