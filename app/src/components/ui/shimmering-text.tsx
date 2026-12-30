import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface ShimmeringTextProps
  extends Omit<ComponentProps<"span">, "children"> {
  /**
   * The text's colour where the light isn't, any CSS colour.
   *
   * @default "var(--muted-foreground)"
   */
  baseColor?: string;
  /**
   * One pass of the light across the text, the short rest before the next
   * one included, in milliseconds.
   *
   * @default 2000
   */
  duration?: number;
  /**
   * The colour of the light as it passes each character, any CSS colour.
   *
   * @default "var(--foreground)"
   */
  shimmerColor?: string;
  /** The text. Its line breaks (`\n`) are kept. */
  text: string;
  /** Each character also lifts a little as the light passes it. @default false */
  wave?: boolean;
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

/** Words and the spaces between them, characters numbered across the text. */
const splitText = (text: string) => {
  let chars = 0;
  return text
    .split(SPACES)
    .filter(Boolean)
    .map((part, key) => {
      if (SPACE.test(part)) {
        return { chars: [], key, part };
      }
      const word = {
        chars: graphemes(part).map((value, offset) => ({
          index: chars + offset,
          value,
        })),
        key,
        part,
      };
      chars += word.chars.length;
      return word;
    });
};

/**
 * Text with light running through it: each character brightens in turn,
 * start to end, then the light rests a moment and passes again, for a
 * status that's working ("Thinking…") or a headline that should glint.
 * Each character runs the `shimmering-text` colour keyframes, delayed by its
 * place in the text, so one pass always takes the same time whatever the
 * text's length; `wave` adds a small lift in step. CSS only; with reduced
 * motion the text rests in its base colour.
 *
 * @cssvar --shimmering-text-color The text's colour where the light isn't.
 * @cssvar --shimmering-text-shimmer-color The light's colour.
 * @cssvar --shimmering-text-duration One pass of the light and its rest (`2s`).
 */
export const ShimmeringText = (props: ShimmeringTextProps) => {
  const {
    baseColor,
    duration,
    shimmerColor,
    text,
    wave = false,
    className,
    ...rest
  } = props;
  const words = splitText(text);
  const count = words.reduce((total, word) => total + word.chars.length, 0);
  return (
    <span className={className} data-slot="shimmering-text" {...rest}>
      <span className="sr-only">{text}</span>
      <span
        aria-hidden="true"
        className="whitespace-pre-line text-[color:var(--shimmering-text-color,var(--muted-foreground))]"
        dir="auto"
        style={
          {
            "--shimmering-text-color": baseColor,
            "--shimmering-text-count": Math.max(count, 1),
            "--shimmering-text-duration":
              duration === undefined ? undefined : `${duration}ms`,
            "--shimmering-text-shimmer-color": shimmerColor,
          } as CSSProperties
        }
      >
        {words.map((word) =>
          word.chars.length === 0 ? (
            word.part
          ) : (
            <span className="inline-block whitespace-nowrap" key={word.key}>
              {word.chars.map((char) => (
                <span
                  className={cn(
                    "inline-block motion-reduce:animate-none",
                    wave
                      ? "animate-shimmering-text-wave"
                      : "animate-shimmering-text"
                  )}
                  data-slot="shimmering-text-char"
                  key={char.index}
                  style={
                    { "--shimmering-text-index": char.index } as CSSProperties
                  }
                >
                  {char.value}
                </span>
              ))}
            </span>
          )
        )}
      </span>
    </span>
  );
};
