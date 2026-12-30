"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PauseIcon,
  PlayIcon,
} from "lucide-react";
import {
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface Testimonial {
  /** Their role, such as "CTO at Northwind". */
  designation: string;
  /** Who said it: the caption, and the photo's alternative text. */
  name: string;
  /** What they said. */
  quote: string;
  /** Their photo's URL. */
  src: string;
}

export interface AnimatedTestimonialsProps
  extends Omit<ComponentProps<"section">, "children" | "defaultValue"> {
  /**
   * Whether it moves on to the next testimonial by itself. It pauses while
   * the pointer is over it or focus is in it, a button stops it, and it
   * stays off when the reader asked for reduced motion.
   *
   * @default false
   */
  autoplay?: boolean;
  /**
   * The testimonial shown first, by its place in `testimonials`, when you
   * don't pass `value`.
   *
   * @default 0
   */
  defaultValue?: number;
  /** How long each testimonial stays with `autoplay`, in milliseconds. @default 5000 */
  interval?: number;
  /** Called with the new place after the previous or next button, an arrow key or autoplay moves. */
  onValueChange?: (value: number) => void;
  /** The testimonials, in order: each with a quote, a name, a role and a photo. */
  testimonials: Testimonial[];
  /** The testimonial shown, by its place in `testimonials`, when you hold it yourself. */
  value?: number;
}

/** The tilt of each photo behind the front one, in degrees: varied by place, never random. */
const TILTS = [-6, 8, -9, 4, 10, -3, 7, -8];

const SPACES = /(\s+)/;
const SPACE = /^\s+$/;

/** A place brought into 0 to count − 1, either way round. */
const wrap = (index: number, count: number) =>
  count > 0 ? ((index % count) + count) % count : 0;

/** The photos: each with its tilt and its depth in the stack, the first on top. */
const photosOf = (testimonials: Testimonial[]) =>
  testimonials.map((testimonial, index) => ({
    depth: testimonials.length + 2 - index,
    index,
    name: testimonial.name,
    src: testimonial.src,
    tilt: TILTS[index % TILTS.length] ?? 0,
  }));

/** A quote's words and the spaces between them, the words numbered for their delay. */
const wordsOf = (quote: string) => {
  let words = 0;
  return quote
    .split(SPACES)
    .filter(Boolean)
    .map((part, key) => {
      if (SPACE.test(part)) {
        return { key, part, word: -1 };
      }
      words += 1;
      return { key, part, word: words - 1 };
    });
};

/** The move an arrow key makes: the arrow pointing forward goes forward, either way the text runs. */
const stepOf = (key: string, rtl: boolean) => {
  if (key === "ArrowRight") {
    return rtl ? -1 : 1;
  }
  if (key === "ArrowLeft") {
    return rtl ? 1 : -1;
  }
  return 0;
};

/**
 * Testimonials as a stack of photos beside the words: the current photo
 * stands at the front, the others tilted behind it, and moving on lifts
 * the next one up out of the stack as its quote comes in word by word, each
 * word sharpening from a blur. The photos move by CSS transitions of
 * `rotate`, `scale` and `opacity`, the lift and the words by the
 * `animated-testimonials-*` keyframes. Previous and next buttons move it,
 * and the arrow keys while one has focus; with `autoplay` it moves on by
 * itself, pausing while
 * the pointer is over it or focus is in it, with a button to stop it. The
 * quote is announced politely when it changes. With reduced motion the
 * photos and words change in place and autoplay stays off.
 */
export const AnimatedTestimonials = (props: AnimatedTestimonialsProps) => {
  const {
    autoplay = false,
    defaultValue = 0,
    interval = 5000,
    onValueChange,
    testimonials,
    value,
    className,
    ...rest
  } = props;
  const root = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState(defaultValue);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [reduced, setReduced] = useState(false);
  const changed = useRef(onValueChange);
  const count = testimonials.length;
  const shown = wrap(value ?? own, count);
  const current = testimonials[shown];
  const playable = autoplay && !reduced && count > 1;
  const rotating = playable && !stopped && !hovered && !focused;

  // Followed while the page is open: turning reduced motion on stops autoplay.
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // Read by the autoplay timer, so a parent that passes a new function on
  // every render doesn't restart the countdown.
  useEffect(() => {
    changed.current = onValueChange;
  }, [onValueChange]);

  useEffect(() => {
    if (!rotating) {
      return;
    }
    const timer = window.setTimeout(() => {
      const next = wrap(shown + 1, count);
      setOwn(next);
      changed.current?.(next);
    }, interval);
    return () => window.clearTimeout(timer);
  }, [count, interval, rotating, shown]);

  const move = (step: number) => {
    const next = wrap(shown + step, count);
    setOwn(next);
    onValueChange?.(next);
  };

  const previous = () => move(-1);
  const next = () => move(1);
  const toggle = () => setStopped(!stopped);
  const focus = () => setFocused(true);
  const blur = () => setFocused(false);

  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = stepOf(event.key, root.current?.matches(":dir(rtl)") ?? false);
    if (step !== 0 && count > 1) {
      event.preventDefault();
      move(step);
    }
  };

  return (
    <section
      aria-label="Testimonials"
      aria-roledescription="carousel"
      className={cn("@container/animated-testimonials w-full", className)}
      data-slot="animated-testimonials"
      {...rest}
    >
      <div
        className="grid @xl/animated-testimonials:grid-cols-2 grid-cols-1 @xl/animated-testimonials:gap-16 gap-10 [--animated-testimonials-dir:1] rtl:[--animated-testimonials-dir:-1]"
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        ref={root}
      >
        <div
          className="relative h-80 w-full @xl/animated-testimonials:max-w-none max-w-sm"
          data-slot="animated-testimonials-photos"
        >
          {photosOf(testimonials).map((photo) => (
            <img
              alt={photo.index === shown ? photo.name : ""}
              aria-hidden={photo.index === shown ? undefined : "true"}
              className="absolute inset-0 z-(--animated-testimonials-depth) size-full origin-bottom rotate-[calc(var(--animated-testimonials-tilt)*var(--animated-testimonials-dir)*1deg)] scale-95 select-none rounded-3xl bg-muted object-cover object-center opacity-70 transition-[rotate,scale,opacity] duration-400 ease-in-out data-[state=active]:z-40 data-[state=active]:rotate-0 data-[state=active]:scale-100 data-[state=active]:opacity-100 motion-safe:data-[state=active]:animate-animated-testimonials-rise motion-reduce:transition-none"
              data-slot="animated-testimonials-photo"
              data-state={photo.index === shown ? "active" : "inactive"}
              draggable={false}
              height={500}
              key={photo.index}
              src={photo.src}
              style={
                {
                  "--animated-testimonials-depth": photo.depth,
                  "--animated-testimonials-tilt": photo.tilt,
                } as CSSProperties
              }
              width={500}
            />
          ))}
        </div>
        <div className="flex flex-col justify-between gap-8 py-4">
          <div
            aria-atomic="true"
            aria-live={rotating ? "off" : "polite"}
            data-slot="animated-testimonials-content"
          >
            {[shown].map((index) => (
              <figure
                className="motion-safe:animate-animated-testimonials-in"
                data-slot="animated-testimonials-item"
                key={index}
              >
                <figcaption>
                  <div
                    className="font-semibold text-2xl text-foreground tracking-tight"
                    data-slot="animated-testimonials-name"
                  >
                    {current?.name}
                  </div>
                  <div
                    className="text-muted-foreground text-sm"
                    data-slot="animated-testimonials-designation"
                  >
                    {current?.designation}
                  </div>
                </figcaption>
                <blockquote
                  className="mt-8 text-lg text-muted-foreground"
                  data-slot="animated-testimonials-quote"
                >
                  <span className="sr-only">{current?.quote}</span>
                  <span aria-hidden="true" dir="auto">
                    {wordsOf(current?.quote ?? "").map((word) =>
                      word.word < 0 ? (
                        word.part
                      ) : (
                        <span
                          className="inline-block motion-safe:animate-animated-testimonials-word"
                          key={word.key}
                          style={
                            {
                              "--animated-testimonials-word": word.word,
                            } as CSSProperties
                          }
                        >
                          {word.part}
                        </span>
                      )
                    )}
                  </span>
                </blockquote>
              </figure>
            ))}
          </div>
          <div
            className="flex items-center gap-3"
            data-slot="animated-testimonials-controls"
          >
            <Button
              aria-label="Previous testimonial"
              onBlur={blur}
              onClick={previous}
              onFocus={focus}
              onKeyDown={keyDown}
              pill
              size="icon-sm"
              variant="secondary"
            >
              <ChevronLeftIcon
                aria-hidden="true"
                className="size-4 transition-transform duration-300 group-hover/button:rotate-12 motion-reduce:transition-none rtl:-scale-x-100"
              />
            </Button>
            <Button
              aria-label="Next testimonial"
              onBlur={blur}
              onClick={next}
              onFocus={focus}
              onKeyDown={keyDown}
              pill
              size="icon-sm"
              variant="secondary"
            >
              <ChevronRightIcon
                aria-hidden="true"
                className="size-4 transition-transform duration-300 group-hover/button:-rotate-12 motion-reduce:transition-none rtl:-scale-x-100"
              />
            </Button>
            {playable ? (
              <Button
                aria-label={
                  stopped ? "Play testimonials" : "Pause testimonials"
                }
                onBlur={blur}
                onClick={toggle}
                onFocus={focus}
                onKeyDown={keyDown}
                pill
                size="icon-sm"
                variant="ghost"
              >
                {stopped ? (
                  <PlayIcon aria-hidden="true" className="size-3.5" />
                ) : (
                  <PauseIcon aria-hidden="true" className="size-3.5" />
                )}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
};
