"use client";

import {
  type ComponentProps,
  type CSSProperties,
  useEffect,
  useState,
} from "react";
import { cn } from "@/lib/utils";

export interface RotatingTextProps
  extends Omit<ComponentProps<"span">, "children"> {
  /** Which way the texts roll: up, the next rising from below, or down. @default "up" */
  direction?: "up" | "down";
  /** How long each text stays, in milliseconds. @default 2500 */
  duration?: number;
  /**
   * The time between one letter rolling and the next, in milliseconds; `0`
   * rolls the whole text at once.
   *
   * @default 30
   */
  stagger?: number;
  /** The texts, shown in turn from the first; a text may be a few words. */
  texts: string[];
}

const segmenter =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

/** A list's items with their place: keys and delays from data. */
const numbered = (list: string[]) =>
  list.map((value, index) => ({ index, value }));

/** A text's letters, whole (emoji and accents stay one letter), numbered. */
const lettersOf = (text: string) =>
  numbered(
    segmenter
      ? Array.from(segmenter.segment(text), (part) => part.segment)
      : Array.from(text)
  );

/** The text a tick shows, and the one it replaces (none at first). */
const turnOf = (texts: string[], tick: number) => ({
  current: texts[tick % texts.length] ?? "",
  previous: tick > 0 ? (texts[(tick - 1) % texts.length] ?? "") : "",
});

/** Where the next text comes in from: a line below, or a line above. */
const FROM = { down: "-100%", up: "100%" };

/**
 * Texts that roll through a window like a slot machine's reel: each letter
 * of the outgoing text rolls out of sight while the same letter of the next
 * rolls in behind it, one letter after the other. A timer counts the turns
 * and flips `data-turn` between `a` and `b`, which restarts the
 * `rotating-text-in` and `rotating-text-out` keyframes; the window fades
 * out at its top and bottom edges, so letters roll over a drum rather than
 * off a cliff. Every text sits in the same grid cell, invisible, so the
 * widest holds the width. It pauses while the pointer is over it.
 *
 * @cssvar --rotating-text-stagger The time between one letter rolling and the next (`30ms`).
 */
export const RotatingText = (props: RotatingTextProps) => {
  const {
    direction = "up",
    duration = 2500,
    stagger,
    texts,
    className,
    ...rest
  } = props;
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const turn = turnOf(texts, tick);

  useEffect(() => {
    if (paused || texts.length < 2) {
      return;
    }
    const timer = window.setTimeout(() => setTick(tick + 1), duration);
    return () => window.clearTimeout(timer);
  }, [duration, paused, tick, texts.length]);

  const hold = () => setPaused(true);
  const release = () => setPaused(false);

  return (
    <span
      className={cn("group/rotating-text", className)}
      data-slot="rotating-text"
      data-turn={tick % 2 === 0 ? "a" : "b"}
      {...rest}
    >
      <span className="sr-only">{texts.join(", ")}</span>
      {/* The window: room above and below for the reel, faded at its edges, given back by the margins. */}
      <span
        aria-hidden="true"
        className="-my-[0.3em] inline-grid whitespace-pre py-[0.3em] [mask-image:linear-gradient(transparent,#000_0.25em,#000_calc(100%_-_0.25em),transparent)]"
        dir="auto"
        onPointerEnter={hold}
        onPointerLeave={release}
        style={
          {
            "--rotating-text-stagger":
              stagger === undefined ? undefined : `${stagger}ms`,
            "--rotating-text-y": FROM[direction],
          } as CSSProperties
        }
      >
        {/* Every text, unseen in one cell: the widest sets the width. */}
        {numbered(texts).map((text) => (
          <span className="invisible [grid-area:1/1]" key={text.index}>
            {text.value}
          </span>
        ))}
        <span className="[grid-area:1/1]" data-slot="rotating-text-word">
          {lettersOf(turn.current).map((letter) => (
            <span
              className="inline-block motion-safe:group-data-[turn=a]/rotating-text:animate-rotating-text-in motion-safe:group-data-[turn=b]/rotating-text:animate-rotating-text-in-again"
              key={letter.index}
              style={{ "--rotating-text-index": letter.index } as CSSProperties}
            >
              {letter.value}
            </span>
          ))}
        </span>
        <span className="pointer-events-none [grid-area:1/1]">
          {lettersOf(turn.previous).map((letter) => (
            <span
              className="inline-block opacity-0 motion-safe:group-data-[turn=a]/rotating-text:animate-rotating-text-out motion-safe:group-data-[turn=b]/rotating-text:animate-rotating-text-out-again"
              key={letter.index}
              style={{ "--rotating-text-index": letter.index } as CSSProperties}
            >
              {letter.value}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
};
