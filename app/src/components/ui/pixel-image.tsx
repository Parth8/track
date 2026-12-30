"use client";

import { RotateCcwIcon } from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** A grid named columns × rows. */
export type PixelImageGrid = "6x4" | "8x8" | "8x3" | "4x6" | "3x8";

export interface PixelImageCustomGrid {
  cols: number;
  rows: number;
}

export interface PixelImageProps
  extends Omit<React.ComponentProps<"div">, "children"> {
  /**
   * What the picture shows, for assistive tech. The pieces themselves are
   * hidden from it.
   */
  alt: string;
  /**
   * The delay before the pieces turn from grey to colour, in milliseconds.
   *
   * @default 1300
   */
  colorRevealDelay?: number;
  /**
   * Any grid from 1 × 1 to 16 × 16; it replaces `grid` when it's valid.
   */
  customGrid?: PixelImageCustomGrid;
  /**
   * Whether the pieces arrive grey and turn to colour once assembled.
   *
   * @default true
   */
  grayscaleAnimation?: boolean;
  /**
   * The grid the picture splits into, columns × rows.
   *
   * @default "6x4"
   */
  grid?: PixelImageGrid;
  /**
   * The spread of the pieces' start times, in milliseconds: the last
   * piece starts this long after the first.
   *
   * @default 1200
   */
  maxAnimationDelay?: number;
  /**
   * How long each piece takes to fade in, in milliseconds.
   *
   * @default 1000
   */
  pixelFadeInDuration?: number;
  /**
   * Whether a Replay button sits in the top-end corner. It's hidden under
   * reduced motion, where the picture shows at once.
   *
   * @default false
   */
  showReplayButton?: boolean;
  /** The image's URL. */
  src: string;
}

interface Piece {
  clip: string;
  delay: string;
  id: number;
}

const GRIDS: Record<PixelImageGrid, PixelImageCustomGrid> = {
  "3x8": { cols: 3, rows: 8 },
  "4x6": { cols: 4, rows: 6 },
  "6x4": { cols: 6, rows: 4 },
  "8x3": { cols: 8, rows: 3 },
  "8x8": { cols: 8, rows: 8 },
};

const fits = (count: number) =>
  Number.isInteger(count) && count >= 1 && count <= 16;

/** The custom grid when it's whole and 1 to 16 each way, else the named one. */
const gridOf = (grid: PixelImageGrid, custom?: PixelImageCustomGrid) =>
  custom && fits(custom.cols) && fits(custom.rows) ? custom : GRIDS[grid];

/** An edge's place as a percentage, half a pixel past it so pieces overlap. */
const edge = (part: number, count: number) =>
  `calc(${((part * 100) / count).toFixed(4)}% - 0.5px)`;

/**
 * Each piece's clip (an `inset()` around its cell) and start time. The
 * order is a fixed scramble of the index, so the server and the browser
 * agree on it.
 */
const piecesOf = (size: PixelImageCustomGrid, spread: number): Piece[] => {
  const total = size.cols * size.rows;

  return Array.from({ length: total }, (_, id) => {
    const col = id % size.cols;
    const row = Math.floor(id / size.cols);

    return {
      clip: `inset(${edge(row, size.rows)} ${edge(size.cols - col - 1, size.cols)} ${edge(size.rows - row - 1, size.rows)} ${edge(col, size.cols)})`,
      // The scramble takes each step from 0 to total - 1 once, so the last
      // piece starts `spread` after the first.
      delay: `${Math.round((((id * 23) % total) * spread) / Math.max(1, total - 1))}ms`,
      id,
    };
  });
};

/** `idle` until the image has loaded; `a` and `b` swap on each replay. */
type Run = "idle" | "a" | "b";

const replayed = (run: Run): Run => (run === "a" ? "b" : "a");

/**
 * An image that arrives as a grid of pieces, each fading in on its own
 * beat, grey first and then in colour. The motion is CSS keyframes; it
 * starts once the image has loaded, and under reduced motion the picture
 * shows at once, in colour.
 *
 * @cssvar --pixel-image-duration How long each piece fades in (`pixelFadeInDuration`).
 * @cssvar --pixel-image-color-delay When the colour arrives (`colorRevealDelay`).
 */
export const PixelImage = (props: PixelImageProps) => {
  const {
    alt,
    className,
    colorRevealDelay = 1300,
    customGrid,
    grayscaleAnimation = true,
    grid = "6x4",
    maxAnimationDelay = 1200,
    pixelFadeInDuration = 1000,
    showReplayButton = false,
    src,
    style,
    ...rest
  } = props;
  // On the pieces' box rather than the root, where a `ref` you pass lands.
  const frame = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<Run>("idle");

  const pieces = piecesOf(gridOf(grid, customGrid), maxAnimationDelay);

  const start = () => {
    setRun((current) => (current === "idle" ? "a" : current));
  };

  // An image the browser had already loaded fires no load event here.
  useEffect(() => {
    if (frame.current?.querySelector("img")?.complete) {
      setRun((current) => (current === "idle" ? "a" : current));
    }
  }, []);

  return (
    <div
      className={cn(
        "group/pixel-image relative aspect-square w-full max-w-96 select-none rounded-xl",
        className
      )}
      data-run={run}
      data-slot="pixel-image"
      style={
        {
          "--pixel-image-color-delay": `${colorRevealDelay}ms`,
          "--pixel-image-duration": `${pixelFadeInDuration}ms`,
          ...style,
        } as React.CSSProperties
      }
      {...rest}
    >
      <div
        aria-label={alt}
        className="absolute inset-0 overflow-hidden rounded-[inherit]"
        ref={frame}
        role="img"
      >
        {pieces.map((piece) => (
          <div
            className={cn(
              "absolute inset-0 [clip-path:var(--pixel-image-clip)]",
              "motion-safe:group-data-[run=idle]/pixel-image:opacity-0",
              "motion-safe:group-data-[run=a]/pixel-image:animate-pixel-image-piece",
              "motion-safe:group-data-[run=b]/pixel-image:animate-pixel-image-piece-again"
            )}
            data-slot="pixel-image-piece"
            key={piece.id}
            style={
              {
                "--pixel-image-clip": piece.clip,
                "--pixel-image-delay": piece.delay,
              } as React.CSSProperties
            }
          >
            {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: load and error start the reveal; nothing to press. */}
            {/* biome-ignore lint/correctness/useImageSize: every piece fills the frame, which sets the size. */}
            <img
              alt=""
              className={cn(
                "size-full object-cover",
                grayscaleAnimation &&
                  "motion-safe:group-data-[run=a]/pixel-image:animate-pixel-image-color motion-safe:group-data-[run=b]/pixel-image:animate-pixel-image-color-again"
              )}
              draggable={false}
              onError={start}
              onLoad={start}
              src={src}
            />
          </div>
        ))}
      </div>
      {showReplayButton ? (
        <Button
          className="absolute end-2 top-2 z-10 bg-background/80 backdrop-blur-sm motion-reduce:hidden"
          data-slot="pixel-image-replay"
          onClick={() => setRun(replayed)}
          size="sm"
          variant="outline"
        >
          <RotateCcwIcon aria-hidden="true" />
          Replay
        </Button>
      ) : null}
    </div>
  );
};
