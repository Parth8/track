"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  LockIcon,
  PanelLeftIcon,
  PlusIcon,
  RotateCwIcon,
  ShareIcon,
  ShieldHalfIcon,
} from "lucide-react";
import {
  type ComponentProps,
  type CSSProperties,
  useEffect,
  useRef,
  useState,
} from "react";
import { cn } from "@/lib/utils";

export interface SafariProps extends ComponentProps<"div"> {
  /**
   * What the screenshot or video shows, read by screen readers. Leave it
   * empty when the picture is decoration.
   *
   * @default ""
   */
  alt?: string;
  /**
   * How much of the toolbar shows: `default` has the sidebar, back and
   * forward, share, new tab and tabs buttons around the address bar;
   * `simple` keeps the window buttons and the address bar.
   *
   * @default "default"
   */
  mode?: "default" | "simple";
  /**
   * The screen's width divided by its height, such as `16 / 10`. A picture
   * of another shape is cropped to it.
   *
   * @default 1.6
   */
  ratio?: number;
  /** An image that fills the screen, cropped to it from the top. */
  src?: string;
  /** The address shown in the address bar, after a padlock. */
  url?: string;
  /**
   * A video that fills the screen, muted and looping. It plays on its own
   * while it's on screen, with a button to pause it, except under reduced
   * motion, where it waits with its controls showing.
   */
  videoSrc?: string;
}

const ICON = "size-4 shrink-0";

/**
 * A macOS Safari window drawn around a screen: the three window buttons, an
 * address bar with a padlock and the page's address, and in the default
 * mode the sidebar, back, forward, share, new tab and tabs buttons. The
 * toolbar is a picture, hidden from assistive tech; the screen below is a
 * real box, so an image, a video or any children fill it, the children
 * above the image and the video. The window is HTML in the theme's neutral
 * tokens: it mirrors in right-to-left pages, and narrow windows drop the
 * side buttons (a container query).
 */
export const Safari = (props: SafariProps) => {
  const {
    alt = "",
    children,
    className,
    mode = "default",
    ratio = 1.6,
    src,
    url,
    videoSrc,
    ...rest
  } = props;
  const video = useRef<HTMLVideoElement>(null);
  /** The visitor paused it, so coming back into view doesn't restart it. */
  const held = useRef(false);
  const [paused, setPaused] = useState(false);
  const full = mode === "default";

  useEffect(() => {
    const node = video.current;
    if (!(node && videoSrc)) {
      return;
    }
    // Inline in both cases: without it, Safari on an iPhone plays the video
    // full screen.
    node.playsInline = true;
    // Played from here, not by `autoplay`: under reduced motion it waits
    // with its controls showing, over `src` when there is one.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.controls = true;
      return;
    }
    node.muted = true;
    // Only while it's on screen, so that `preload="none"` holds: a window
    // further down the page downloads nothing until it's scrolled to.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) {
        node.pause();
      } else if (!held.current) {
        // A refused autoplay leaves it paused, with the play button showing.
        node.play().catch(() => setPaused(node.paused));
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [videoSrc]);

  const toggleVideo = () => {
    const node = video.current;
    if (!node) {
      return;
    }
    held.current = !node.paused;
    if (node.paused) {
      node.play().catch(() => undefined);
    } else {
      node.pause();
    }
  };

  return (
    <div
      className={cn(
        "@container/safari",
        "flex w-full flex-col overflow-hidden",
        "rounded-xl border bg-card shadow-xs/5",
        className
      )}
      data-mode={mode}
      data-slot="safari"
      {...rest}
    >
      <div
        aria-hidden="true"
        className="flex h-11 shrink-0 items-center @md/safari:gap-4 gap-3 border-b px-3.5 text-muted-foreground"
        data-slot="safari-toolbar"
      >
        <div className="flex shrink-0 gap-2" data-slot="safari-controls">
          <span className="size-3 rounded-full bg-foreground/12" />
          <span className="size-3 rounded-full bg-foreground/12" />
          <span className="size-3 rounded-full bg-foreground/12" />
        </div>
        {full ? (
          <div className="@md/safari:flex hidden shrink-0 items-center gap-3">
            <PanelLeftIcon className={cn(ICON, "rtl:-scale-x-100")} />
            <ChevronLeftIcon className={cn(ICON, "ms-1 rtl:-scale-x-100")} />
            <ChevronRightIcon
              className={cn(ICON, "opacity-50 rtl:-scale-x-100")}
            />
          </div>
        ) : null}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2">
          {full ? (
            <ShieldHalfIcon className={cn(ICON, "@md/safari:block hidden")} />
          ) : null}
          <div
            className={cn(
              "relative flex h-7 w-full min-w-0 max-w-md items-center justify-center gap-1.5 rounded-md bg-muted px-3 text-xs",
              full && "px-7"
            )}
            data-slot="safari-address"
          >
            {url ? (
              <>
                <LockIcon className="size-3 shrink-0" />
                <span className="truncate" dir="ltr">
                  {url}
                </span>
              </>
            ) : null}
            {full ? <RotateCwIcon className="absolute end-2.5 size-3" /> : null}
          </div>
        </div>
        {full ? (
          <div className="@md/safari:flex hidden shrink-0 items-center gap-3">
            <ShareIcon className={ICON} />
            <PlusIcon className={ICON} />
            <CopyIcon className={ICON} />
          </div>
        ) : (
          <span className="@sm/safari:block hidden w-13 shrink-0" />
        )}
      </div>
      <div
        className="relative isolate aspect-(--safari-ratio) overflow-hidden bg-muted"
        data-slot="safari-screen"
        style={{ "--safari-ratio": ratio } as CSSProperties}
      >
        {/* The image and the video sit below the screen's own layer, so
            children paint over them whether or not they are positioned. */}
        {src ? (
          <img
            alt={videoSrc ? "" : alt}
            className="absolute inset-0 -z-10 size-full object-cover object-top"
            height={1000}
            src={src}
            width={1600}
          />
        ) : null}
        {videoSrc ? (
          <video
            aria-label={alt || undefined}
            className="absolute inset-0 -z-10 size-full object-cover object-top"
            loop
            muted
            onPause={() => setPaused(true)}
            onPlay={() => setPaused(false)}
            preload="none"
            ref={video}
            src={videoSrc}
          />
        ) : null}
        {children}
        {videoSrc ? (
          <button
            aria-label={paused ? "Play video" : "Pause video"}
            className={cn(
              "absolute end-3 bottom-3 flex size-8 items-center justify-center rounded-full bg-background/80 text-foreground shadow-xs outline-none backdrop-blur-sm transition-opacity motion-reduce:hidden",
              "in-[[data-slot=safari-screen]:hover]:opacity-100 opacity-0 pointer-coarse:opacity-100 focus-visible:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 data-paused:opacity-100"
            )}
            data-paused={paused ? "" : undefined}
            data-slot="safari-video-toggle"
            onClick={toggleVideo}
            type="button"
          >
            <svg
              aria-hidden="true"
              className="size-3.5"
              fill="currentColor"
              viewBox="0 0 24 24"
            >
              {paused ? (
                <path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />
              ) : (
                <path d="M6 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm9 0h3a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" />
              )}
            </svg>
          </button>
        ) : null}
      </div>
    </div>
  );
};
