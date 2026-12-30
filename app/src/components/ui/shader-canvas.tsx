"use client";

import {
  type ComponentProps,
  type CSSProperties,
  useEffect,
  useRef,
} from "react";
import { cn } from "@/lib/utils";
import { mountShader } from "@/lib/shader-runtime";

export interface ShaderCanvasProps extends ComponentProps<"div"> {
  /** `Params` fields that are colours (`vec3f`), as any CSS colour. */
  colors?: Record<string, string | undefined>;
  /**
   * What shows until the first frame and in browsers without WebGPU: a CSS
   * `background` value (gradients, sizes, a colour) that looks like the
   * shader. It can use the colour props' `--shader-<field>` variables.
   */
  fallback?: string;
  /** The WGSL: `Params` at `@group(0) @binding(0) var<uniform> u`, and `fs_main`. */
  fragment: string;
  /** Whether `u.pointer` follows the pointer. @default false */
  interactive?: boolean;
  /** Holds the current frame. @default false */
  paused?: boolean;
  /** Render scale, from 0.25 to 1, of the screen's pixels (capped at 2×). @default 1 */
  quality?: number;
  /** Animation speed: 1 is normal, 0 holds the frame. @default 1 */
  speed?: number;
  /** The moment, in seconds, drawn first and kept with reduced motion. @default 0 */
  still?: number;
  /** A fixed moment, in seconds: draws it and doesn't animate. */
  time?: number;
  /** The shader's own `Params` fields. */
  uniforms?: Record<string, number | readonly number[]>;
}

/**
 * A WGSL fragment shader on WebGPU, behind its children. The shader fills
 * the box, runs only while it's on screen, and draws one still frame with
 * reduced motion. Until the first frame, and in browsers without WebGPU,
 * the box shows `fallback`, a CSS background that looks like the shader.
 * `data-state` is `loading`, `live`, `still` or `unsupported`.
 */
export const ShaderCanvas = (props: ShaderCanvasProps) => {
  const {
    colors,
    fallback,
    fragment,
    interactive = false,
    paused = false,
    quality = 1,
    speed = 1,
    still = 0,
    time,
    uniforms,
    className,
    children,
    ...rest
  } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!(root && canvas)) {
      return;
    }
    // Calling it again with new props updates the running shader.
    const shader = mountShader(root, canvas, {
      colors,
      fragment,
      interactive,
      paused,
      quality,
      speed,
      still,
      time,
      uniforms,
    });
    return () => shader.destroy();
  }, [
    colors,
    fragment,
    interactive,
    paused,
    quality,
    speed,
    still,
    time,
    uniforms,
  ]);

  return (
    <div
      className={cn("group/shader relative isolate overflow-hidden", className)}
      data-slot="shader-canvas"
      ref={rootRef}
      {...rest}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 [background:var(--shader-fallback)]"
        data-slot="shader-canvas-layer"
        style={{ "--shader-fallback": fallback } as CSSProperties}
      >
        <canvas
          className="block size-full opacity-0 transition-opacity duration-500 group-data-[state=live]/shader:opacity-100 group-data-[state=still]/shader:opacity-100"
          data-slot="shader-canvas-canvas"
          ref={canvasRef}
        />
      </div>
      {children}
    </div>
  );
};
