"use client";

import { type PointerEvent, useRef } from "react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";

export interface MagneticButtonProps extends ButtonProps {
  /**
   * How strongly the button follows the pointer: `subtle` travels a sixth
   * of the pointer's distance from its center, `medium` a third and
   * `strong` a half.
   *
   * @default "medium"
   */
  intensity?: "subtle" | "medium" | "strong";
}

/** How much of the pointer's distance from the center the button travels. */
const PULL = { medium: 0.3, strong: 0.5, subtle: 0.16 };

/**
 * A Button that leans toward the pointer while it's over it and springs
 * back when it leaves. Each pointer move writes the offset into two CSS
 * variables on the button, which translate it: a short transition while
 * it follows, and an overshooting cubic-bezier for the release, which
 * reads as a spring. No pull on touch, while disabled, or with reduced
 * motion.
 *
 * @cssvar --magnetic-button-x How far the button is pulled across, in pixels.
 * @cssvar --magnetic-button-y How far the button is pulled down, in pixels.
 */
export const MagneticButton = (props: MagneticButtonProps) => {
  const {
    intensity = "medium",
    onPointerMove,
    onPointerLeave,
    className,
    ...rest
  } = props;
  // The offset last written, to measure from where the button rests.
  const offset = useRef({ x: 0, y: 0 });

  const pull = (node: HTMLElement, x: number, y: number) => {
    offset.current = { x, y };
    node.style.setProperty("--magnetic-button-x", `${x}px`);
    node.style.setProperty("--magnetic-button-y", `${y}px`);
    node.toggleAttribute("data-pulled", x !== 0 || y !== 0);
  };

  const pointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    onPointerMove?.(event);
    if (event.pointerType === "touch") {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - (rect.left - offset.current.x + rect.width / 2);
    const y = event.clientY - (rect.top - offset.current.y + rect.height / 2);
    pull(event.currentTarget, x * PULL[intensity], y * PULL[intensity]);
  };

  const pointerLeave = (event: PointerEvent<HTMLButtonElement>) => {
    onPointerLeave?.(event);
    pull(event.currentTarget, 0, 0);
  };

  return (
    <Button
      className={cn(
        "disabled:translate-none data-disabled:translate-none motion-reduce:translate-none translate-x-[var(--magnetic-button-x,0px)] translate-y-[var(--magnetic-button-y,0px)] transition-[translate,scale] duration-500 ease-[cubic-bezier(0.34,1.8,0.64,1)] data-pulled:duration-150 data-pulled:ease-out",
        className
      )}
      onPointerLeave={pointerLeave}
      onPointerMove={pointerMove}
      {...rest}
    />
  );
};
