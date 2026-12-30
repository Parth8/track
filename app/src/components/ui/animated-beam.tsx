"use client";

import {
  type ComponentProps,
  type CSSProperties,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

export interface AnimatedBeamProps
  extends Omit<ComponentProps<"svg">, "children" | "ref"> {
  /**
   * How far the line bends, in pixels: a positive number bows it up, a
   * negative one down, `0` draws it straight.
   *
   * @default 0
   */
  curvature?: number;
  /**
   * How long the light waits before its first run, in seconds.
   *
   * @default 0
   */
  delay?: number;
  /**
   * How long one run from end to end takes, in seconds.
   *
   * @default 5
   */
  duration?: number;
  /** The horizontal nudge of the end of the line, in pixels. @default 0 */
  endXOffset?: number;
  /** The vertical nudge of the end of the line, in pixels. @default 0 */
  endYOffset?: number;
  /**
   * The `id` of the element the line starts at, from its center. It's
   * looked up inside the beam's parent, the container that holds both ends
   * and the beam.
   */
  from: string;
  /**
   * The colour of the light's tail, any CSS colour. By default the
   * theme's primary.
   */
  gradientStartColor?: string;
  /**
   * The colour of the light's head, any CSS colour. By default the
   * theme's primary, the same as the tail.
   */
  gradientStopColor?: string;
  /**
   * The colour of the line under the light, any CSS colour. By default
   * the theme's muted foreground.
   */
  pathColor?: string;
  /** How opaque the line under the light is, from 0 to 1. @default 0.2 */
  pathOpacity?: number;
  /** The line's width, in pixels. @default 2 */
  pathWidth?: number;
  /**
   * Whether the light runs from `to` back to `from`.
   *
   * @default false
   */
  reverse?: boolean;
  /** The horizontal nudge of the start of the line, in pixels. @default 0 */
  startXOffset?: number;
  /** The vertical nudge of the start of the line, in pixels. @default 0 */
  startYOffset?: number;
  /** The `id` of the element the line ends at, at its center. */
  to: string;
}

/** The line between the two centers, in the container's pixels: none until measured. */
interface Beam {
  d: string;
  height: number;
  width: number;
}

/** No line: before the first measure, and while an end is missing. */
const NONE: Beam = { d: "", height: 0, width: 0 };

/**
 * The light, tail first: each layer a dash of the line (as a share of its
 * length), all ending at the head, so the shortest, brightest one is the
 * head and the longer, fainter ones its tail, from the start colour to the
 * stop colour.
 */
const LAYERS = [
  { color: "var(--animated-beam-from)", length: 0.4, opacity: 0.3 },
  {
    color:
      "color-mix(in oklab, var(--animated-beam-from), var(--animated-beam-to))",
    length: 0.24,
    opacity: 0.6,
  },
  { color: "var(--animated-beam-to)", length: 0.1, opacity: 1 },
];

/**
 * A line drawn between two elements, with a light that runs along it from
 * one to the other, again and again: integrations wired to a hub, a request
 * travelling from a client to a server. The line is measured from the
 * elements' centers and measured again whenever the container or either
 * end changes size, and whenever something inside the container is added,
 * removed, changes its text, `class` or `style`, or ends a transition or an
 * animation, so an end that renders later or moves still gets its line.
 * The light is a dash of the line moved by a CSS animation; with reduced
 * motion it stays off and the line holds still.
 */
export const AnimatedBeam = (props: AnimatedBeamProps) => {
  const {
    from,
    to,
    curvature = 0,
    reverse = false,
    duration = 5,
    delay = 0,
    pathColor,
    pathWidth = 2,
    pathOpacity = 0.2,
    gradientStartColor,
    gradientStopColor,
    startXOffset = 0,
    startYOffset = 0,
    endXOffset = 0,
    endYOffset = 0,
    className,
    style,
    ...rest
  } = props;
  const svg = useRef<SVGSVGElement>(null);
  const [beam, setBeam] = useState<Beam>(NONE);

  // The line, from the ends' centers, now and whenever a box changes size
  // or the container's content changes.
  useEffect(() => {
    const container = svg.current?.parentElement;
    if (!container) {
      return;
    }
    let start: Element | null = null;
    let end: Element | null = null;
    const measure = () => {
      if (!(start && end)) {
        setBeam((last) => (last.d ? NONE : last));
        return;
      }
      // From the container's padding box, where the beam's box sits.
      const box = container.getBoundingClientRect();
      const left = box.left + container.clientLeft;
      const top = box.top + container.clientTop;
      const a = start.getBoundingClientRect();
      const b = end.getBoundingClientRect();
      const startX = a.left - left + a.width / 2 + startXOffset;
      const startY = a.top - top + a.height / 2 + startYOffset;
      const endX = b.left - left + b.width / 2 + endXOffset;
      const endY = b.top - top + b.height / 2 + endYOffset;
      const controlX = (startX + endX) / 2;
      const controlY = startY - curvature;
      const d = `M ${startX},${startY} Q ${controlX},${controlY} ${endX},${endY}`;
      const height = container.clientHeight;
      const width = container.clientWidth;
      // The same line keeps the same state, so a measure that finds nothing
      // new renders nothing.
      setBeam((last) =>
        last.d === d && last.height === height && last.width === width
          ? last
          : { d, height, width }
      );
    };
    const sizes = new ResizeObserver(measure);
    // Looks the ends up again, since either may have been added, removed or
    // replaced since the last look, and measures.
    const find = () => {
      const nextStart = container.querySelector(`#${CSS.escape(from)}`);
      const nextEnd = container.querySelector(`#${CSS.escape(to)}`);
      if (nextStart !== start || nextEnd !== end) {
        start = nextStart;
        end = nextEnd;
        sizes.disconnect();
        sizes.observe(container);
        if (start) {
          sizes.observe(start);
        }
        if (end) {
          sizes.observe(end);
        }
      }
      measure();
    };
    find();
    const content = new MutationObserver(find);
    content.observe(container, {
      attributeFilter: ["class", "id", "style"],
      characterData: true,
      childList: true,
      subtree: true,
    });
    container.addEventListener("transitionend", measure);
    container.addEventListener("animationend", measure);
    return () => {
      content.disconnect();
      sizes.disconnect();
      container.removeEventListener("transitionend", measure);
      container.removeEventListener("animationend", measure);
    };
  }, [from, to, curvature, startXOffset, startYOffset, endXOffset, endYOffset]);

  return (
    <svg
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 size-full overflow-visible",
        "[--animated-beam-from:var(--primary)] [--animated-beam-path:var(--muted-foreground)] [--animated-beam-to:var(--primary)]",
        className
      )}
      data-slot="animated-beam"
      fill="none"
      ref={svg}
      style={
        {
          "--animated-beam-delay": `${delay}s`,
          "--animated-beam-duration": `${duration}s`,
          "--animated-beam-from": gradientStartColor,
          "--animated-beam-path": pathColor,
          "--animated-beam-to": gradientStopColor,
          ...style,
        } as CSSProperties
      }
      viewBox={`0 0 ${beam.width} ${beam.height}`}
      {...rest}
    >
      {beam.d ? (
        <path
          d={beam.d}
          data-slot="animated-beam-path"
          strokeLinecap="round"
          strokeOpacity={pathOpacity}
          strokeWidth={pathWidth}
          style={{ stroke: "var(--animated-beam-path)" }}
        />
      ) : null}
      {beam.d
        ? LAYERS.map((layer) => (
            <path
              className={cn(
                "[stroke-dasharray:var(--animated-beam-length)_3px] [stroke-dashoffset:2px]",
                "motion-reduce:hidden",
                reverse
                  ? "motion-safe:animate-animated-beam-reverse"
                  : "motion-safe:animate-animated-beam"
              )}
              d={beam.d}
              data-slot="animated-beam-light"
              key={layer.length}
              pathLength={1}
              strokeLinecap="round"
              strokeOpacity={layer.opacity}
              strokeWidth={pathWidth}
              style={
                {
                  "--animated-beam-length": `${layer.length}px`,
                  stroke: layer.color,
                } as CSSProperties
              }
            />
          ))
        : null}
    </svg>
  );
};
