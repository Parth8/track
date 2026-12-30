"use client";

import { Minimize2Icon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

/*
 * A click on the image opens Radix's dialog, where a copy of the image
 * grows from its place to the middle of the window and shrinks back as it
 * closes. The dialog keeps focus inside, closes on Escape and locks the
 * page's scroll, and stays open until the copy is back in place. The open
 * view is laid out in CSS, so a resize needs no listener. A style draws the
 * backdrop, the close button and the ring on the button laid over the image
 * for the keyboard.
 */

/** Why the view opened or closed. */
export type ImageZoomOpenChangeReason =
  "trigger-press" | "close-press" | "escape-key" | "scroll" | "swipe";

/** What `onOpenChange` gets besides the new state. */
export interface ImageZoomOpenChangeDetails {
  /** The event behind it: the click, the key press, the wheel or the touch. */
  event: Event;
  /** Why: a press on the image or a button, Escape, the wheel or a swipe. */
  reason: ImageZoomOpenChangeReason;
}

/**
 * The options earlier versions of this file took, from the
 * `react-medium-image-zoom` package they were built on: still read, so code
 * written for them keeps working.
 */
export interface ImageZoomLegacyOptions {
  /** What `closeLabel` is now. */
  a11yNameButtonUnzoom?: string;
  /** What `triggerLabel` is now. */
  a11yNameButtonZoom?: string;
  /** `false` keeps a swipe from closing the view. */
  canSwipeToUnzoom?: boolean;
  /** What `disabled` is now. */
  isDisabled?: boolean;
  /** Runs as the view opens or closes, like `onOpenChange`. */
  onZoomChange?: (value: boolean, data: { event: Event }) => void;
  /** How far a swipe goes, in pixels, before it closes the view. */
  swipeToUnzoomThreshold?: number;
  /** What `zoomMargin` is now. */
  zoomMargin?: number;
}

export interface ImageZoomProps
  extends Omit<React.ComponentProps<"img">, "children"> {
  /**
   * Your own image. The zoom finds the first `img`, `svg`, `[role="img"]`
   * or `[data-zoom]` inside it. Without it, it renders an `img` with the
   * other props.
   *
   * @default undefined
   */
  children?: React.ReactNode;
  /**
   * Names the button that closes the view.
   *
   * @default "Minimize image"
   */
  closeLabel?: string;
  /**
   * Whether it starts open, when `open` isn't set.
   *
   * @default false
   */
  defaultOpen?: boolean;
  /**
   * Turns zooming off.
   *
   * @default false
   */
  disabled?: boolean;
  /**
   * Whether Escape, a turn of the wheel and a swipe close the view. A press
   * on it and its close button always do.
   *
   * @default true
   */
  dismissible?: boolean;
  /**
   * Runs when the view should open or close, with why, like
   * `trigger-press`, `escape-key` or `scroll`.
   *
   * @default undefined
   */
  onOpenChange?: (open: boolean, details: ImageZoomOpenChangeDetails) => void;
  /**
   * Runs once the view has finished opening or closing.
   *
   * @default undefined
   */
  onOpenChangeComplete?: (open: boolean) => void;
  /**
   * Whether the view is open. Set it to control it.
   *
   * @default undefined
   */
  open?: boolean;
  /**
   * The options of earlier versions, built on `react-medium-image-zoom`.
   *
   * @deprecated Use `closeLabel`, `triggerLabel`, `disabled`, `zoomMargin`
   * and `onOpenChange`.
   * @default undefined
   */
  rmiz?: ImageZoomLegacyOptions;
  /**
   * Names the button over the image, followed by the image's alt text.
   *
   * @default "Expand image"
   */
  triggerLabel?: string;
  /**
   * A larger image to show once the view has opened, like a `src` at full
   * size. Its other props go to the zoomed `img`.
   *
   * @default undefined
   */
  zoomInProps?: React.ComponentProps<"img">;
  /**
   * The space left around the zoomed image, in pixels.
   *
   * @default 20
   */
  zoomMargin?: number;
}

const IMAGE_QUERY = ["img", "svg", '[role="img"]', "[data-zoom]"]
  .map((selector) => `${selector}:not([aria-hidden="true"])`)
  .join(",");

const SVG_SRC = /\.svg$/i;

/** A swipe this far, in pixels, closes the view. */
const SWIPE_DISTANCE = 10;

/** The longest the view's motion takes, in ms, with some to spare. */
const MOTION_TIMEOUT = 400;

/** Where the image sits in the wrapper, for the zoom button laid over it. */
interface Ghost {
  borderRadius: string;
  height: number;
  left: number;
  top: number;
  width: number;
}

const sameGhost = (a: Ghost | null, b: Ghost) =>
  a !== null &&
  a.top === b.top &&
  a.left === b.left &&
  a.width === b.width &&
  a.height === b.height &&
  a.borderRadius === b.borderRadius;

const isImg = (el: Element): el is HTMLImageElement => el.tagName === "IMG";

const imageSource = (el: Element) =>
  isImg(el) ? el.currentSrc || el.src : undefined;

const imageLabel = (el: Element) => {
  if (isImg(el)) {
    return el.alt;
  }

  return (
    el.getAttribute("aria-label") ??
    el.querySelector(":scope > title")?.textContent ??
    ""
  );
};

/**
 * Whether the image may grow past its natural size: it's vector, or there's a
 * larger image to show.
 */
const isScalable = (
  target: Element,
  zoomImg: React.ComponentProps<"img"> | undefined
) => {
  const src = imageSource(target);

  return (
    !isImg(target) ||
    (typeof zoomImg?.src === "string" && zoomImg.src !== "") ||
    (src !== undefined &&
      (src.startsWith("data:image/svg+xml") || SVG_SRC.test(src)))
  );
};

/** The zoomed box's shape: its ratio, and the widest it may grow. */
interface Frame {
  /** The most it grows, in pixels: its natural size, unless it's scalable. */
  cap: number;
  /** Width over height, as the image shows on the page. */
  ratio: number;
}

const frameOf = (target: Element, scalable: boolean): Frame => {
  const rect = target.getBoundingClientRect();
  const ratio =
    rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1;
  if (scalable || !isImg(target) || target.naturalWidth === 0) {
    return { cap: Number.POSITIVE_INFINITY, ratio };
  }
  const { naturalWidth, naturalHeight } = target;

  return {
    cap: naturalWidth > naturalHeight ? naturalWidth : naturalHeight * ratio,
    ratio,
  };
};

/**
 * The open box, in CSS: the window less the margin on every side, at the
 * image's ratio, no wider than its cap, in the middle of the view.
 */
const boxStyle = ({ cap, ratio }: Frame, margin: number) => {
  const width = `calc(100cqw - ${margin * 2}px)`;
  const height = `calc(100cqh - ${margin * 2}px)`;
  const capped = Number.isFinite(cap);

  return {
    height: `min(${width} / ${ratio}, ${height}${capped ? `, ${cap / ratio}px` : ""})`,
    width: `min(${width}, ${height} * ${ratio}${capped ? `, ${cap}px` : ""})`,
  };
};

/**
 * The transform that lays the open box over the image on the page. `box` is
 * the open box without its transform; while it isn't laid out yet, as the
 * view opens, it's worked out from the window, as the CSS lays it out.
 */
const fromTransform = (
  target: Element,
  frame: Frame,
  margin: number,
  box?: { height: number; left: number; top: number; width: number }
) => {
  const rect = target.getBoundingClientRect();
  let open = box;
  if (!open) {
    const root = target.ownerDocument.documentElement;
    const viewWidth = root.clientWidth;
    const viewHeight = root.clientHeight;
    const width = Math.min(
      viewWidth - margin * 2,
      (viewHeight - margin * 2) * frame.ratio,
      frame.cap
    );
    const height = width / frame.ratio;
    open = {
      height,
      left: (viewWidth - width) / 2,
      top: (viewHeight - height) / 2,
      width,
    };
  }
  if (!(open.width > 0)) {
    return "none";
  }
  const x = rect.left + rect.width / 2 - (open.left + open.width / 2);
  const y = rect.top + rect.height / 2 - (open.top + open.height / 2);

  return `translate(${x}px, ${y}px) scale(${rect.width / open.width})`;
};

/** The open box without its transform, from its layout. */
const layoutBox = (el: HTMLElement) => {
  const parent = (
    el.offsetParent ?? el.ownerDocument.body
  ).getBoundingClientRect();

  return {
    height: el.offsetHeight,
    left: parent.left + el.offsetLeft,
    top: parent.top + el.offsetTop,
    width: el.offsetWidth,
  };
};

/** Renames the ids in a copy of an SVG, and what points at them, so the page keeps unique ids. */
const renameSvgIds = (svg: Element, suffix: string) => {
  const ids = new Map<string, string>();
  for (const el of [svg, ...svg.querySelectorAll("[id]")]) {
    if (el.id) {
      ids.set(el.id, `${el.id}${suffix}`);
      el.id = `${el.id}${suffix}`;
    }
  }
  if (ids.size === 0) {
    return;
  }
  const point = (value: string) =>
    value.replace(
      /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)|^#(.+)$/g,
      (match: string, inUrl?: string, bare?: string) => {
        const id = ids.get(inUrl ?? bare ?? "");
        if (!id) {
          return match;
        }
        return inUrl ? `url(#${id})` : `#${id}`;
      }
    );
  for (const el of svg.querySelectorAll("*")) {
    for (const attr of [...el.attributes]) {
      const next = point(attr.value);
      if (next !== attr.value) {
        el.setAttribute(attr.name, next);
      }
    }
    if (el.tagName.toLowerCase() === "style" && el.textContent) {
      let css = el.textContent;
      for (const [from, to] of ids) {
        css = css.replaceAll(`#${from}`, `#${to}`);
      }
      el.textContent = css;
    }
  }
};

/**
 * Runs `done` once the transitions running on `el` have finished, at once
 * when there are none (as under reduced motion). Returns a cleanup that
 * stops waiting.
 */
const whenSettled = (el: HTMLElement, done: () => void) => {
  let waiting = true;
  const finish = () => {
    if (waiting) {
      waiting = false;
      clearTimeout(timer);
      done();
    }
  };
  // Reading them applies the styles just set, so a transition they started
  // is among them.
  const animations = el.getAnimations?.() ?? [];
  const timer = setTimeout(finish, MOTION_TIMEOUT);
  if (animations.length === 0) {
    finish();
  } else {
    Promise.allSettled(animations.map((animation) => animation.finished)).then(
      finish
    );
  }

  return () => {
    waiting = false;
    clearTimeout(timer);
  };
};

interface StageProps {
  alt: string;
  closeLabel: string;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  /** Whether the view is closing: the copy moves back to the image's place. */
  closing: boolean;
  margin: number;
  /** A press on the close button. */
  onClose: (event: Event) => void;
  /** The view has finished opening (`true`) or closing (`false`). */
  onSettled: (open: boolean) => void;
  /** The copy is on screen (`true`), or gone (`false`): the image hides meanwhile. */
  onShown: (shown: boolean) => void;
  target: Element;
  zoomImg?: React.ComponentProps<"img">;
}

const zoomedClassName =
  "absolute inset-0 m-auto max-w-none cursor-zoom-out [transition:transform_300ms_ease] data-starting-style:[transform:var(--image-zoom-from)] group-data-ending-style/image-zoom:[transform:var(--image-zoom-from)] motion-reduce:[transition:none]";

/**
 * What the open dialog shows: the backdrop, the copy of the image, which
 * moves from the image's place to the middle of the window and back, and
 * the close button.
 */
const Stage = (props: StageProps) => {
  const {
    alt,
    closeLabel,
    closeRef,
    closing,
    margin,
    onClose,
    onSettled,
    onShown,
    target,
    zoomImg,
  } = props;
  const [frame] = useState(() => frameOf(target, isScalable(target, zoomImg)));
  // The transform that lays the copy over the image on the page, which it
  // grows from and shrinks back to.
  const [from, setFrom] = useState(() => fromTransform(target, frame, margin));
  // The first frame, drawn in the starting style, so the copy grows from
  // the image's place and the backdrop fades in: styled any other way first,
  // the browser would have nothing to move from.
  const [entering, setEntering] = useState(true);
  const [settled, setSettled] = useState(false);
  const [zoomImgLoaded, setZoomImgLoaded] = useState(false);
  const node = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLSpanElement>(null);
  const callbacks = useRef({ onSettled, onShown });
  callbacks.current = { onSettled, onShown };

  // The image hides while the copy is on screen.
  useLayoutEffect(() => {
    callbacks.current.onShown(true);
    return () => callbacks.current.onShown(false);
  }, []);

  // The starting style comes off after a frame, and the copy moves.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frameId = requestAnimationFrame(() => {
      timer = setTimeout(() => setEntering(false));
    });
    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(timer);
    };
  }, []);

  // Open once the copy has stopped moving.
  useEffect(() => {
    const el = node.current;
    if (entering || closing || !el) {
      return;
    }
    return whenSettled(el, () => {
      setSettled(true);
      callbacks.current.onSettled(true);
    });
  }, [entering, closing]);

  // Closing, it goes back to wherever the image is now, then the dialog closes.
  useLayoutEffect(() => {
    const el = node.current;
    if (!(closing && el)) {
      return;
    }
    setFrom(fromTransform(target, frame, margin, layoutBox(el)));
  }, [closing, target, frame, margin]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new place for it to go back to moves it again, so the wait starts over.
  useEffect(() => {
    const el = node.current;
    if (!(closing && el)) {
      return;
    }
    return whenSettled(el, () => callbacks.current.onSettled(false));
  }, [closing, from]);

  // The larger image loads as the view opens, and takes over once it has.
  const zoomSrc = typeof zoomImg?.src === "string" ? zoomImg.src : "";
  const zoomSizes = zoomImg?.sizes;
  const zoomSrcSet = zoomImg?.srcSet;
  const zoomCrossOrigin = zoomImg?.crossOrigin;
  useEffect(() => {
    setZoomImgLoaded(false);
    if (!zoomSrc) {
      return;
    }
    let live = true;
    const img = new Image();
    img.sizes = zoomSizes ?? "";
    img.srcset = zoomSrcSet ?? "";
    if (zoomCrossOrigin !== undefined) {
      img.crossOrigin = zoomCrossOrigin === "" ? "anonymous" : zoomCrossOrigin;
    }
    img.src = zoomSrc;
    img
      .decode()
      .catch(() => undefined)
      .then(() => {
        if (live && img.complete && img.naturalWidth > 0) {
          setZoomImgLoaded(true);
        }
      });

    return () => {
      live = false;
    };
  }, [zoomSrc, zoomSizes, zoomSrcSet, zoomCrossOrigin]);

  const copy = !isImg(target);

  useLayoutEffect(() => {
    const el = host.current;
    if (!(copy && el)) {
      return;
    }
    const clone = target.cloneNode(true) as HTMLElement | SVGElement;
    renameSvgIds(clone, "-zoom");
    clone.removeAttribute("tabindex");
    Object.assign(clone.style, {
      display: "block",
      height: "100%",
      margin: "0",
      maxHeight: "none",
      maxWidth: "none",
      width: "100%",
    });
    el.replaceChildren(clone);
  }, [copy, target]);

  const style = {
    ...boxStyle(frame, margin),
    "--image-zoom-from": from,
  } as React.CSSProperties;
  const starting = entering ? "" : undefined;
  let zoomed: React.ReactNode;

  if (copy) {
    zoomed = (
      <span
        className={zoomedClassName}
        data-slot="image-zoom-image"
        data-starting-style={starting}
        ref={(el) => {
          host.current = el;
          node.current = el;
        }}
        style={style}
      />
    );
  } else {
    const img = target as HTMLImageElement;
    const { objectFit, objectPosition } = getComputedStyle(img);
    zoomed = (
      // biome-ignore lint/correctness/useImageSize: it fills the open box, which its style sizes.
      <img
        alt={alt}
        crossOrigin={
          (img.crossOrigin ??
            undefined) as React.ComponentProps<"img">["crossOrigin"]
        }
        sizes={img.sizes || undefined}
        src={imageSource(img)}
        srcSet={img.srcset || undefined}
        {...(!closing && settled && zoomImgLoaded ? zoomImg : undefined)}
        className={zoomedClassName}
        data-slot="image-zoom-image"
        data-starting-style={starting}
        ref={(el) => {
          node.current = el;
        }}
        style={{ ...style, objectFit, objectPosition } as React.CSSProperties}
      />
    );
  }

  return (
    <span
      className="group/image-zoom absolute inset-0 block [container-type:size]"
      data-ending-style={closing ? "" : undefined}
    >
      <span
        aria-hidden="true"
        className="bg-background absolute inset-0 [transition:opacity_300ms_ease] data-starting-style:opacity-0 group-data-ending-style/image-zoom:opacity-0 motion-reduce:[transition:none]"
        data-slot="image-zoom-overlay"
        data-starting-style={starting}
      />
      {zoomed}
      <button
        aria-label={closeLabel}
        className={cn(
          buttonVariants({ size: "icon-sm", variant: "ghost" }),
          "opacity-0 focus-visible:opacity-100 absolute end-4 top-4"
        )}
        onClick={(event) => onClose(event.nativeEvent)}
        ref={closeRef}
        type="button"
      >
        <Minimize2Icon aria-hidden="true" />
      </button>
    </span>
  );
};

/** Finds the image among the children, and where it sits, as both change. */
const useTrackedImage = (
  content: React.RefObject<HTMLElement | null>,
  wrap: React.RefObject<HTMLElement | null>
) => {
  const [target, setTarget] = useState<Element | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const targetRef = useRef<Element | null>(null);
  targetRef.current = target;

  const measureGhost = useRef(() => {
    const box = wrap.current;
    const image = targetRef.current;
    if (!(box && image)) {
      return;
    }
    const outer = box.getBoundingClientRect();
    const rect = image.getBoundingClientRect();
    const next = {
      borderRadius: getComputedStyle(image).borderRadius,
      height: rect.height,
      left: rect.left - outer.left,
      top: rect.top - outer.top,
      width: rect.width,
    };
    setGhost((current) => (sameGhost(current, next) ? current : next));
  }).current;

  useLayoutEffect(() => {
    const el = content.current;
    if (!el) {
      return;
    }
    const find = () =>
      setTarget((current) => {
        const next = el.querySelector(IMAGE_QUERY);
        return current === next ? current : next;
      });
    find();
    const observer = new MutationObserver(() => {
      find();
      measureGhost();
    });
    observer.observe(el, { attributes: true, childList: true, subtree: true });

    return () => observer.disconnect();
  }, [content, measureGhost]);

  useLayoutEffect(() => {
    if (!target) {
      setGhost(null);
      return;
    }
    measureGhost();
    const resizes = new ResizeObserver(() => measureGhost());
    resizes.observe(target);
    if (wrap.current) {
      resizes.observe(wrap.current);
    }
    if (!isImg(target)) {
      return () => resizes.disconnect();
    }
    const onLoad = () => setLoaded(target.naturalWidth > 0);
    onLoad();
    target.addEventListener("load", onLoad);

    return () => {
      resizes.disconnect();
      target.removeEventListener("load", onLoad);
    };
  }, [target, wrap, measureGhost]);

  const hasImage =
    target !== null &&
    (loaded || !isImg(target)) &&
    ghost !== null &&
    ghost.width > 0 &&
    ghost.height > 0;

  return { ghost, hasImage, target };
};

const pageZoomed = () => (window.visualViewport?.scale ?? 1) > 1;

const contentClassName =
  "fixed inset-0 z-50 size-full max-h-none max-w-none overflow-hidden outline-none";

interface ZoomDialogProps
  extends Pick<
    React.HTMLAttributes<HTMLElement>,
    | "onClick"
    | "onTouchCancel"
    | "onTouchEnd"
    | "onTouchMove"
    | "onTouchStart"
    | "onWheel"
  > {
  /** A press on the image opened it: focus goes to the view, not its close button. */
  byPointer: boolean;
  children: React.ReactNode;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  /** Names the view. */
  label: string;
  /** Escape, pressed in the view. */
  onEscape: (event: Event) => void;
  /** Open from the press to the end of the closing motion. */
  open: boolean;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

/**
 * Radix's dialog around the view: focus kept inside and back on the zoom
 * button after, the page's scroll locked, Escape. Its open state follows
 * the view's, which closes it once the image is back in place.
 */
const ZoomDialog = (props: ZoomDialogProps) => {
  const {
    byPointer,
    children,
    closeRef,
    label,
    onEscape,
    open,
    triggerRef,
    ...handlers
  } = props;
  const content = useRef<HTMLDivElement>(null);

  return (
    <DialogPrimitive.Root open={open}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={contentClassName}
          data-slot="image-zoom-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus({ preventScroll: true });
          }}
          onEscapeKeyDown={(event) => {
            event.preventDefault();
            onEscape(event);
          }}
          onInteractOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const first = byPointer ? content.current : closeRef.current;
            first?.focus({ preventScroll: true });
          }}
          ref={content}
          {...handlers}
        >
          <DialogPrimitive.Title className="sr-only">
            {label}
          </DialogPrimitive.Title>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

/** The view's state: open, moving back to the image before it closes, or closed. */
type Phase = "open" | "closing" | "closed";

/** The options, with the earlier `rmiz` ones where these aren't set. */
const optionsOf = (props: ImageZoomProps) => {
  const { rmiz } = props;

  return {
    canSwipe: rmiz?.canSwipeToUnzoom !== false,
    closeLabel:
      props.closeLabel ?? rmiz?.a11yNameButtonUnzoom ?? "Minimize image",
    disabled: props.disabled ?? rmiz?.isDisabled ?? false,
    margin: props.zoomMargin ?? rmiz?.zoomMargin ?? 20,
    swipeDistance: rmiz?.swipeToUnzoomThreshold ?? SWIPE_DISTANCE,
    triggerLabel:
      props.triggerLabel ?? rmiz?.a11yNameButtonZoom ?? "Expand image",
  };
};

/**
 * An image that opens larger over the page on click, on Radix's dialog.
 * Without children it renders the `img` itself.
 *
 * @attr data-found Present once it holds an image it can open, unless it's `disabled`.
 */
export const ImageZoom = (props: ImageZoomProps) => {
  const {
    alt = "",
    children,
    className,
    closeLabel,
    defaultOpen = false,
    disabled,
    dismissible = true,
    height,
    onOpenChange,
    onOpenChangeComplete,
    open,
    rmiz,
    triggerLabel,
    width,
    zoomInProps,
    zoomMargin,
    ...rest
  } = props;
  const options = optionsOf(props);
  const isDisabled = options.disabled;
  const src = typeof rest.src === "string" ? rest.src : undefined;
  // `zoomImg` only for a separate zoom image: with a source of its own, the
  // image fills the window, so the same file would be blown up past its
  // natural size.
  const zoomImg =
    zoomInProps === undefined ? undefined : { src, ...zoomInProps };
  const [openState, setOpenState] = useState(defaultOpen);
  const isOpen = open ?? openState;
  const [phase, setPhase] = useState<Phase>("closed");
  const [shown, setShown] = useState(false);
  // Opened with a click on the image, focus goes to the view itself, and back
  // to the zoom button without its ring: Chrome would show one on both after
  // the click, which focused nothing.
  const [byPointer, setByPointer] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const settled = useRef(false);
  const swipe = useRef<number | undefined>(undefined);
  const wasOpen = useRef(false);
  const { ghost, hasImage, target } = useTrackedImage(content, wrap);

  // The view follows `open`; closing, it stays until the image is back.
  useEffect(() => {
    if (!hasImage) {
      setPhase("closed");
    } else if (isOpen) {
      setPhase("open");
    } else {
      setPhase((current) => (current === "open" ? "closing" : current));
    }
  }, [isOpen, hasImage]);

  // Focus goes back to the zoom button if closing left it nowhere.
  useEffect(() => {
    if (phase !== "closed") {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) {
      return;
    }
    wasOpen.current = false;
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body) {
        trigger.current?.focus({ preventScroll: true });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [phase]);

  const request = (
    next: boolean,
    reason: ImageZoomOpenChangeReason,
    event: Event
  ) => {
    const allowed = next
      ? !(isDisabled || isOpen) && hasImage
      : isOpen && (dismissible || reason === "close-press");
    if (!allowed) {
      return;
    }
    if (next) {
      settled.current = false;
    }
    onOpenChange?.(next, { event, reason });
    rmiz?.onZoomChange?.(next, { event });
    if (open === undefined) {
      setOpenState(next);
    }
  };

  const onSettled = (opened: boolean) => {
    if (opened) {
      settled.current = true;
    } else {
      setPhase("closed");
    }
    onOpenChangeComplete?.(opened);
  };

  // The image takes the click, so its context menu and dragging stay the image's.
  const onContentClick = (event: React.MouseEvent<HTMLElement>) => {
    if (target?.contains(event.target as Node)) {
      setByPointer(true);
      request(true, "trigger-press", event.nativeEvent);
    }
  };

  // A press on the backdrop or the image closes it; one on its button
  // closes it as its own.
  const onStageClick = (event: React.MouseEvent<HTMLElement>) => {
    const from = event.target as Element;
    if (!from.closest("button")) {
      request(false, "close-press", event.nativeEvent);
    }
  };

  // Scrolling closes the open view once it has settled, unless the page is
  // zoomed in, where the wheel pans it.
  const onWheel = (event: React.WheelEvent<HTMLElement>) => {
    if (settled.current && !(event.ctrlKey || pageZoomed())) {
      request(false, "scroll", event.nativeEvent);
    }
  };

  // A short swipe up or down closes it, unless it's a pinch or the page is
  // zoomed in.
  const onTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    swipe.current =
      event.touches.length > 1 || !options.canSwipe
        ? undefined
        : event.changedTouches[0]?.screenY;
  };
  const onTouchMove = (event: React.TouchEvent<HTMLElement>) => {
    const y = event.changedTouches[0]?.screenY;
    if (
      swipe.current !== undefined &&
      y !== undefined &&
      Math.abs(y - swipe.current) > options.swipeDistance &&
      !pageZoomed()
    ) {
      swipe.current = undefined;
      request(false, "swipe", event.nativeEvent);
    }
  };
  const onTouchEnd = () => {
    swipe.current = undefined;
  };

  const label = target ? imageLabel(target) : "";

  return (
    <span className="relative block w-full" data-slot="image-zoom" ref={wrap}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the image's click; the keyboard has the button over it. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the button over the image takes the keyboard. */}
      {/* biome-ignore lint/a11y/noNoninteractiveElementInteractions: the same click, on the image. */}
      <span
        className="[&[data-found]_:is(img,svg,[role=img],[data-zoom])]:cursor-zoom-in"
        data-found={hasImage && !isDisabled ? "" : undefined}
        data-slot="image-zoom-content"
        onClick={onContentClick}
        ref={content}
        // The image hides while the view shows its copy.
        style={shown ? { visibility: "hidden" } : undefined}
      >
        {children ?? (
          <img
            alt={alt}
            className={cn("h-auto w-full", className)}
            height={height}
            width={width}
            {...rest}
          />
        )}
      </span>
      {hasImage ? (
        // Laid over the image for the keyboard; the image takes the pointer.
        <button
          aria-expanded={phase !== "closed"}
          aria-haspopup="dialog"
          aria-label={
            label ? `${options.triggerLabel}: ${label}` : options.triggerLabel
          }
          className="outline-none focus-visible:not-data-pointer:ring-3 focus-visible:not-data-pointer:ring-ring/50 pointer-events-none absolute"
          data-pointer={byPointer ? "" : undefined}
          disabled={isDisabled}
          onBlur={() => setByPointer(false)}
          onClick={(event) => {
            setByPointer(false);
            request(true, "trigger-press", event.nativeEvent);
          }}
          ref={trigger}
          style={ghost ?? undefined}
          type="button"
        />
      ) : null}
      <ZoomDialog
        byPointer={byPointer}
        closeRef={closeButton}
        label={label || options.triggerLabel}
        onClick={onStageClick}
        onEscape={(event) => request(false, "escape-key", event)}
        onTouchCancel={onTouchEnd}
        onTouchEnd={onTouchEnd}
        onTouchMove={onTouchMove}
        onTouchStart={onTouchStart}
        onWheel={onWheel}
        open={phase !== "closed"}
        triggerRef={trigger}
      >
        {target && phase !== "closed" ? (
          <Stage
            alt={label}
            closeLabel={options.closeLabel}
            closeRef={closeButton}
            closing={phase === "closing"}
            margin={options.margin}
            onClose={(event) => request(false, "close-press", event)}
            onSettled={onSettled}
            onShown={setShown}
            target={target}
            zoomImg={zoomImg}
          />
        ) : null}
      </ZoomDialog>
    </span>
  );
};
