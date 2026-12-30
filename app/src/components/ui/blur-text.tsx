"use client";

import {
  type AnimationEvent,
  type ComponentProps,
  type CSSProperties,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

export interface BlurTextProps
  extends Omit<ComponentProps<"span">, "children"> {
  /** What it animates in: whole words, or each character. @default "words" */
  by?: "words" | "characters";
  /** Where each word or character comes in from. @default "top" */
  direction?: "top" | "bottom";
  /**
   * How long one word or character takes to come into focus, in
   * milliseconds.
   *
   * @default 700
   */
  duration?: number;
  /** Called once the last word or character is in focus. */
  onComplete?: () => void;
  /**
   * The time between one word or character and the next, in milliseconds.
   *
   * @default 150 (words), 40 (characters)
   */
  stagger?: number;
  /** The text. */
  text: string;
  /**
   * When it plays: as soon as it's on the page, or once it scrolls into
   * view.
   *
   * @default "view"
   */
  trigger?: "mount" | "view";
}

const segmenter =
  typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : undefined;

/** A word's characters, whole (emoji and accents stay one character). */
const graphemes = (word: string) =>
  segmenter
    ? Array.from(segmenter.segment(word), (part) => part.segment)
    : Array.from(word);

const SPACES = /(\s+)/;
const SPACE = /^\s+$/;

/** Words and the spaces between them, words and characters numbered across the text. */
const splitText = (text: string) => {
  let chars = 0;
  let words = 0;
  return text
    .split(SPACES)
    .filter(Boolean)
    .map((part, key) => {
      if (SPACE.test(part)) {
        return { chars: [], key, part, word: -1 };
      }
      const word = {
        chars: graphemes(part).map((value, offset) => ({
          index: chars + offset,
          value,
        })),
        key,
        part,
        word: words,
      };
      chars += word.chars.length;
      words += 1;
      return word;
    });
};

/** Each unit that animates: `blur-text` keyframes, delayed by its index. */
const UNIT =
  "inline-block animate-blur-text group-data-[view=out]/blur-text:[animation-play-state:paused] motion-reduce:animate-none [@media(scripting:none)]:animate-none";

/**
 * Text that comes into focus a word (or a character) at a time: each one
 * fades in from a blur and a small drop, one after the other, once the text
 * scrolls into view. The `blur-text` keyframes run on each word, delayed by
 * its index; an IntersectionObserver on the text starts them. With reduced
 * motion the text is simply there.
 *
 * @cssvar --blur-text-duration One word's fade into focus (`700ms`).
 * @cssvar --blur-text-y How far each word drops in from (`-0.5em`, from the top).
 */
export const BlurText = (props: BlurTextProps) => {
  const {
    by = "words",
    direction = "top",
    duration,
    onComplete,
    stagger,
    text,
    trigger = "view",
    className,
    ...rest
  } = props;
  const root = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(trigger === "mount");
  const completed = useRef(false);
  const words = splitText(text);
  // The last word or character, whose end is the whole text's.
  const last =
    by === "words"
      ? Math.max(-1, ...words.map((word) => word.word))
      : words.reduce((count, word) => count + word.chars.length, 0) - 1;

  useEffect(() => {
    const node = root.current;
    if (trigger !== "view" || !node) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setVisible(true);
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [trigger]);

  // With reduced motion nothing plays, so nothing ends: it's complete once shown.
  useEffect(() => {
    if (
      visible &&
      !completed.current &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      completed.current = true;
      onComplete?.();
    }
  }, [visible, onComplete]);

  const animationEnd = (event: AnimationEvent<HTMLSpanElement>) => {
    if ((event.target as HTMLElement).dataset.last !== undefined) {
      onComplete?.();
    }
  };

  return (
    <span
      className={cn("group/blur-text", className)}
      data-slot="blur-text"
      data-view={visible ? "in" : "out"}
      ref={root}
      {...rest}
    >
      <span className="sr-only">{text}</span>
      <span
        aria-hidden="true"
        dir="auto"
        onAnimationEnd={animationEnd}
        style={
          {
            "--blur-text-duration":
              duration === undefined ? undefined : `${duration}ms`,
            "--blur-text-stagger": `${stagger ?? (by === "words" ? 150 : 40)}ms`,
            "--blur-text-y": direction === "top" ? "-0.5em" : "0.5em",
          } as CSSProperties
        }
      >
        {words.map((word) => {
          if (word.word < 0) {
            return word.part;
          }
          if (by === "words") {
            return (
              <span
                className={UNIT}
                data-last={word.word === last ? "" : undefined}
                key={word.key}
                style={{ "--blur-text-index": word.word } as CSSProperties}
              >
                {word.part}
              </span>
            );
          }
          return (
            <span className="inline-block whitespace-nowrap" key={word.key}>
              {word.chars.map((char) => (
                <span
                  className={UNIT}
                  data-last={char.index === last ? "" : undefined}
                  key={char.index}
                  style={{ "--blur-text-index": char.index } as CSSProperties}
                >
                  {char.value}
                </span>
              ))}
            </span>
          );
        })}
      </span>
    </span>
  );
};
