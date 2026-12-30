"use client";

import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";

export interface IconButtonProps
  extends Omit<ButtonProps, "aria-label" | "children"> {
  /** Whether the button is on (pressed), to hold that state yourself. */
  active?: boolean;
  /**
   * The color of the filled icon and its burst, any CSS color.
   *
   * @default "var(--primary)"
   */
  activeColor?: string;
  /**
   * Play the burst (a ring and a spray of dots) and the pop when a press
   * turns the button on. Without it the icon still fills.
   *
   * @default true
   */
  animate?: boolean;
  /**
   * What the button does, read out in place of the icon: `Like`,
   * `Bookmark`, `Star`. Required, since the button has no text.
   */
  "aria-label": string;
  /**
   * Whether the button starts on, when it keeps its own state.
   *
   * @default false
   */
  defaultActive?: boolean;
  /**
   * The icon, such as `<HeartIcon />` from `lucide-react`: its outline
   * fills in `activeColor` when on.
   */
  icon: ReactNode;
  /** Called with the new state each time the button is pressed. */
  onActiveChange?: (active: boolean) => void;
}

/** Six dots around the icon, each flying out on its own line. */
const DOTS = Array.from({ length: 6 }, (_, index) => {
  const angle = (index * Math.PI) / 3 - Math.PI / 2;
  return {
    "--icon-button-x": `${Math.round(Math.cos(angle) * 20)}px`,
    "--icon-button-y": `${Math.round(Math.sin(angle) * 20)}px`,
  } as CSSProperties;
});

/** Each part of the burst plays when the slot's `data-burst` flips. */
const BURST =
  "pointer-events-none absolute opacity-0 group-data-[burst=a]/icon:animate-icon-button-burst group-data-[burst=b]/icon:animate-icon-button-burst-again motion-reduce:hidden";

/**
 * An icon-only toggle Button (like, bookmark, star) that fills its icon
 * when on. A press that turns it on pops the icon and sends a ring and a
 * spray of dots out from it: the press swaps the icon slot between two
 * names of the `icon-button` keyframes, which restarts them. `aria-pressed`
 * carries the state; the fill is a CSS transition on the slot's
 * `data-state`. No pop or burst with reduced motion.
 *
 * @cssvar --icon-button-color The filled icon's and the burst's color.
 */
export const IconButton = (props: IconButtonProps) => {
  const {
    icon,
    active,
    defaultActive = false,
    onActiveChange,
    activeColor,
    animate = true,
    variant = "ghost",
    size = "icon-sm",
    pill = true,
    onClick,
    ...rest
  } = props;
  const [own, setOwn] = useState(defaultActive);
  const slot = useRef<HTMLSpanElement>(null);
  const on = active ?? own;

  const click = (event: MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    const node = slot.current;
    if (!on && animate && node) {
      node.dataset.burst = node.dataset.burst === "a" ? "b" : "a";
    }
    setOwn(!on);
    onActiveChange?.(!on);
  };

  return (
    <Button
      aria-pressed={on}
      onClick={click}
      pill={pill}
      size={size}
      variant={variant}
      {...rest}
    >
      <span
        aria-hidden="true"
        className="group/icon relative grid place-items-center [--icon-button-color:var(--primary)]"
        data-slot="icon-button-icon"
        data-state={on ? "on" : "off"}
        ref={slot}
        style={{ "--icon-button-color": activeColor } as CSSProperties}
      >
        <span
          className={cn(
            BURST,
            "-inset-2 rounded-full border-(--icon-button-color) border-2 bg-[radial-gradient(circle,color-mix(in_oklch,var(--icon-button-color)_35%,transparent),transparent_70%)] [--icon-button-from:0.4] [--icon-button-to:1.5]"
          )}
          data-slot="icon-button-ring"
        />
        {DOTS.map((style, index) => (
          <span
            className={cn(
              BURST,
              "inset-0 m-auto size-1 rounded-full bg-(--icon-button-color) [--icon-button-from:1] [--icon-button-to:0.2]"
            )}
            data-slot="icon-button-dot"
            // biome-ignore lint/suspicious/noArrayIndexKey: the dots are a fixed list, each one its index.
            key={index}
            style={style}
          />
        ))}
        <span
          className="relative grid place-items-center transition-[color] duration-200 group-hover/button:text-(--icon-button-color) group-focus-visible/button:text-(--icon-button-color) group-data-[state=on]/icon:text-(--icon-button-color) motion-safe:group-data-[burst=a]/icon:animate-icon-button-pop motion-safe:group-data-[burst=b]/icon:animate-icon-button-pop-again [&_svg]:fill-transparent [&_svg]:transition-[fill] [&_svg]:duration-200 group-data-[state=on]/icon:[&_svg]:fill-(--icon-button-color)"
          data-slot="icon-button-glyph"
        >
          {icon}
        </span>
      </span>
    </Button>
  );
};
