"use client";

import {
  ImageCropper as ArkImageCropper,
  useImageCropper as useArkImageCropper,
  useImageCropperContext as useArkImageCropperContext,
} from "@ark-ui/react/image-cropper";
import type React from "react";
import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export const useImageCropper = useArkImageCropper;
export const useImageCropperContext = useArkImageCropperContext;
export const ImageCropperContext = ArkImageCropper.Context;

// The frame's proportions, `--cropper-aspect`, are the photo's own, set once
// it has loaded (16 / 9 if it fails to). A class that sets the ratio or the
// height wins over them.
const imageCropperRootClassName = cn(
  "[--cropper-accent:var(--color-white)] [--cropper-handler-size:--spacing(2)] [--cropper-handler-width:--spacing(1)]",
  "relative",
  "w-full",
  "aspect-(--cropper-aspect)"
);

const ImageCropperFrame = (props: { children?: React.ReactNode }) => {
  const { children } = props;
  const viewportRef = useRef<HTMLDivElement>(null);

  // zag draws the photo to fill the frame and maps each axis back to the file
  // on its own, so a frame of other proportions stretches the photo and the
  // export. The frame takes the photo's proportions in the capture phase of
  // its load, before the cropper's own handler measures it for the first
  // crop. Until then the frame has no height: zag starts no crop in a frame
  // it can't see, so it has none to rescale when the frame changes.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const root = viewport?.parentElement;
    if (!(viewport && root)) {
      return;
    }
    const fit = (target: EventTarget | null) => {
      if (
        !(
          target instanceof HTMLImageElement &&
          target.matches('[data-scope="image-cropper"][data-part="image"]') &&
          target.complete
        )
      ) {
        return;
      }
      if (target.naturalWidth > 0 && target.naturalHeight > 0) {
        root.style.setProperty(
          "--cropper-aspect",
          `${target.naturalWidth} / ${target.naturalHeight}`
        );
      } else if (
        target.currentSrc &&
        !root.style.getPropertyValue("--cropper-aspect")
      ) {
        root.style.setProperty("--cropper-aspect", "16 / 9");
      }
    };
    const onLoadOrError = (event: Event) => fit(event.target);
    // A photo that loaded before hydration fires no load event.
    fit(
      viewport.querySelector('[data-scope="image-cropper"][data-part="image"]')
    );
    viewport.addEventListener("load", onLoadOrError, true);
    viewport.addEventListener("error", onLoadOrError, true);
    return () => {
      viewport.removeEventListener("load", onLoadOrError, true);
      viewport.removeEventListener("error", onLoadOrError, true);
    };
  }, []);

  return (
    <ArkImageCropper.Viewport
      className={cn("size-full", "overflow-hidden")}
      data-slot="image-cropper-viewport"
      ref={viewportRef}
    >
      {children}
    </ArkImageCropper.Viewport>
  );
};

/*
 * UI SDK's cropper API, on Ark's: the root takes the image's `src`, a
 * `shape`, a first crop in the image's own pixels (`defaultCrop`) and a
 * `controller`, and `onCropChange` gets the crop in the image's own pixels
 * and why it changed. Ark's `details.crop`, in the frame's pixels, is on
 * the same object, so a handler written for Ark still reads it.
 */

/** A quarter turn clockwise, in degrees. */
export type ImageRotation = 0 | 90 | 180 | 270;

/** A region of the image, in the image's own pixels, as it shows after its turn and flips. */
export interface ImageCrop {
  flipX?: boolean;
  flipY?: boolean;
  height: number;
  rotation?: ImageRotation;
  width: number;
  x: number;
  y: number;
}

/** Why the crop changed. Ours tells a load, the pointer, the wheel, the keys and a controller apart. */
export type ImageCropperCropChangeReason =
  | "image-load"
  | "drag"
  | "pinch"
  | "wheel"
  | "step-key"
  | "zoom-key"
  | "zoom-input"
  | "rotate-key"
  | "rotate-press"
  | "flip-press"
  | "aspect-ratio-change"
  | "imperative";

/** What `onCropChange` gets beside the crop. */
export interface ImageCropperCropChangeDetails {
  /** Kept for UI SDK's shape: Ark's change has already happened. */
  cancel: () => void;
  reason: ImageCropperCropChangeReason;
}

/** Ark's crop, in the frame's pixels, as Ark's `onCropChange` gets it. */
interface FrameCrop {
  crop: { height: number; width: number; x: number; y: number };
}

type ArkCropper = ReturnType<typeof useArkImageCropperContext>;

/** Sets and reads a cropper from outside it: pass it as the cropper's `controller`. */
export interface ImageCropperController {
  /** Mirrors the image left to right, or top to bottom with `"vertical"`. */
  flip: (direction?: "horizontal" | "vertical") => boolean;
  /** Moves focus to the selection. */
  focus: () => void;
  /** The crop in the image's pixels, or `null` until the image loads. */
  getCrop: () => Required<ImageCrop> | null;
  /** How far the crop magnifies, as UI SDK counts it: 1 when it's as large as the frame allows at its ratio. */
  getZoom: () => number;
  /** Turns the image a quarter clockwise, or counterclockwise with `-1`. */
  rotate: (direction?: 1 | -1) => boolean;
  /** Sets the crop, given in the image's pixels. Returns whether it changed. */
  setCrop: (crop: ImageCrop) => boolean;
  /** Zooms to a level, as `getZoom` counts it, within Ark's `minZoom` and `maxZoom`. */
  setZoom: (zoom: number) => boolean;
}

interface Linked {
  cropper: ArkCropper;
  /** Runs a change the controller makes, marked as one. */
  imperative: (change: () => void) => void;
  root: HTMLElement | null;
}

const linkedCroppers = new WeakMap<ImageCropperController, Linked>();

const turnOf = (degrees: number) =>
  ((((Math.round(degrees / 90) * 90) % 360) + 360) % 360) as ImageRotation;

/** The crop in the image's own pixels, or `null` before the image loads. */
const imageCropOf = (cropper: ArkCropper): Required<ImageCrop> | null => {
  if (!(cropper.naturalSize.width > 0 && cropper.crop.width > 0)) {
    return null;
  }
  const data = cropper.getCropData();
  return {
    flipX: cropper.flip.horizontal,
    flipY: cropper.flip.vertical,
    height: data.height,
    rotation: turnOf(cropper.rotation),
    width: data.width,
    x: data.x,
    y: data.y,
  };
};

/**
 * How many times the largest crop at the crop's own ratio fits the crop:
 * UI SDK's zoom counts from there (1 is the largest crop), Ark's from the
 * image at rest under its own first crop.
 */
const fitOf = (cropper: ArkCropper) => {
  const { height, width } = cropper.viewportRect;
  const { crop } = cropper;
  return crop.width > 0 && crop.height > 0
    ? Math.min(width / crop.width, height / crop.height)
    : 1;
};

/** A crop in the image's pixels as Ark's, in the frame's, at the cropper's zoom and pan. */
const frameCropOf = (cropper: ArkCropper, crop: ImageCrop) => {
  const { height, width } = cropper.viewportRect;
  const scale = width / cropper.naturalSize.width;
  const { zoom, offset } = cropper;
  const along = (at: number, middle: number, shift: number) =>
    (at * scale - middle) * zoom + middle + shift;
  return {
    height: crop.height * scale * zoom,
    width: crop.width * scale * zoom,
    x: along(crop.x, width / 2, offset.x),
    y: along(crop.y, height / 2, offset.y),
  };
};

/** Makes a controller: `useState(createImageCropperController)`. */
export const createImageCropperController = (): ImageCropperController => {
  const run = (change: (cropper: ArkCropper) => boolean) => {
    const linked = linkedCroppers.get(controller);
    if (!linked) {
      return false;
    }
    let changed = false;
    linked.imperative(() => {
      changed = change(linked.cropper);
    });
    return changed;
  };
  const controller: ImageCropperController = {
    flip: (direction = "horizontal") =>
      run((cropper) => {
        if (direction === "vertical") {
          cropper.flipVertically();
        } else {
          cropper.flipHorizontally();
        }
        return true;
      }),
    focus: () =>
      linkedCroppers
        .get(controller)
        ?.root?.querySelector<HTMLElement>('[data-part="selection"]')
        ?.focus(),
    getCrop: () => {
      const linked = linkedCroppers.get(controller);
      return linked ? imageCropOf(linked.cropper) : null;
    },
    getZoom: () => {
      const cropper = linkedCroppers.get(controller)?.cropper;
      return cropper ? cropper.zoom * fitOf(cropper) : 1;
    },
    rotate: (direction = 1) =>
      run((cropper) => {
        cropper.rotateBy(90 * direction);
        return true;
      }),
    setCrop: (crop) =>
      run((cropper) => {
        if (cropper.naturalSize.width === 0) {
          return false;
        }
        cropper.setCrop(frameCropOf(cropper, crop));
        return true;
      }),
    setZoom: (zoom) =>
      run((cropper) => {
        const next = zoom / fitOf(cropper);
        if (Math.abs(cropper.zoom - next) < 1e-6) {
          return false;
        }
        cropper.setZoom(next);
        return true;
      }),
  };
  return controller;
};

/** The image the root was given, for its `ImageCropperImage`. */
const SourceContext = createContext<string | undefined>(undefined);

/** The keys that zoom and that move the crop. */
const ZOOM_KEYS = new Set(["+", "-", "=", "_"]);

interface UiSdkCropperProps {
  /** A controller from `createImageCropperController`, to set and read the cropper from outside it. */
  controller?: ImageCropperController;
  /** The crop it starts with, in the image's own pixels, put in once the image loads. */
  defaultCrop?: ImageCrop;
  onCropChange?: (
    crop: Required<ImageCrop> & FrameCrop,
    details: ImageCropperCropChangeDetails
  ) => void;
  /** The shape of the crop area, as Ark's `cropShape`, which wins when both are given. */
  shape?: "rectangle" | "circle";
  /** The image's URL, for an `ImageCropperImage` with no `src` of its own. */
  src?: string;
}

/**
 * Inside Ark's root: links the controller, says each crop the image's
 * pixels see, and puts `defaultCrop` in once the image is in.
 */
const CropperBridge = (
  props: Omit<UiSdkCropperProps, "shape" | "src"> & {
    reason: React.RefObject<ImageCropperCropChangeReason>;
  }
) => {
  const { controller, defaultCrop, onCropChange, reason } = props;
  const cropper = useArkImageCropperContext();
  const marker = useRef<HTMLSpanElement>(null);
  const said = useRef("");
  const seated = useRef(false);

  useLayoutEffect(() => {
    if (!controller) {
      return;
    }
    linkedCroppers.set(controller, {
      cropper,
      imperative: (change) => {
        const before = reason.current;
        reason.current = "imperative";
        change();
        queueMicrotask(() => {
          if (reason.current === "imperative") {
            reason.current = before;
          }
        });
      },
      root: marker.current?.closest('[data-scope="image-cropper"]') ?? null,
    });
  });

  const crop = imageCropOf(cropper);
  const key = crop ? JSON.stringify(crop) : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: the crop's text is its identity
  useLayoutEffect(() => {
    if (!crop || key === said.current) {
      return;
    }
    if (defaultCrop && !seated.current) {
      seated.current = true;
      cropper.setCrop(frameCropOf(cropper, defaultCrop));
      return;
    }
    said.current = key;
    onCropChange?.(
      { ...crop, crop: cropper.crop },
      { cancel: () => undefined, reason: reason.current }
    );
    if (reason.current === "image-load") {
      reason.current = "drag";
    }
  }, [key]);

  return <span hidden ref={marker} />;
};

interface ImageCropperProps
  extends Omit<
      React.ComponentProps<typeof ArkImageCropper.Root>,
      "onCropChange"
    >,
    UiSdkCropperProps {}

export const ImageCropper = (props: ImageCropperProps) => {
  const {
    className,
    children,
    controller,
    defaultCrop,
    onCropChange,
    shape,
    cropShape = shape,
    src,
    onKeyDownCapture,
    onPointerDownCapture,
    onWheelCapture,
    ...rest
  } = props;
  const reason = useRef<ImageCropperCropChangeReason>("image-load");
  const watch = Boolean(controller || defaultCrop || onCropChange);

  return (
    <ArkImageCropper.Root
      className={cn(imageCropperRootClassName, className)}
      cropShape={cropShape}
      data-slot="image-cropper"
      onKeyDownCapture={(event) => {
        onKeyDownCapture?.(event);
        reason.current = ZOOM_KEYS.has(event.key) ? "zoom-key" : "step-key";
      }}
      onPointerDownCapture={(event) => {
        onPointerDownCapture?.(event);
        reason.current = event.isPrimary ? "drag" : "pinch";
      }}
      onWheelCapture={(event) => {
        onWheelCapture?.(event);
        reason.current = "wheel";
      }}
      {...rest}
    >
      <SourceContext.Provider value={src}>
        <ImageCropperFrame>{children}</ImageCropperFrame>
        {watch ? (
          <CropperBridge
            controller={controller}
            defaultCrop={defaultCrop}
            onCropChange={onCropChange}
            reason={reason}
          />
        ) : null}
      </SourceContext.Provider>
    </ArkImageCropper.Root>
  );
};

/**
 * The cropper on a machine from `useImageCropper`, for code outside the
 * cropper that reads its API, such as `getCroppedImage` on a Save button.
 */
export const ImageCropperRootProvider = (
  props: React.ComponentProps<typeof ArkImageCropper.RootProvider>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkImageCropper.RootProvider
      className={cn(imageCropperRootClassName, className)}
      data-slot="image-cropper"
      {...rest}
    >
      <ImageCropperFrame>{children}</ImageCropperFrame>
    </ArkImageCropper.RootProvider>
  );
};

export const ImageCropperImage = (
  props: React.ComponentProps<typeof ArkImageCropper.Image>
) => {
  const source = useContext(SourceContext);
  const { className, src = source, ...rest } = props;

  return (
    <ArkImageCropper.Image
      className={cn(
        "absolute top-0 left-0",
        "size-full object-contain",
        "select-none",
        "backface-hidden",
        "pointer-events-none",
        "origin-center",
        className
      )}
      data-slot="image-cropper-image"
      src={src}
      {...rest}
    />
  );
};

interface ImageCropperSelectionProps
  extends React.ComponentProps<typeof ArkImageCropper.Selection> {
  /**
   * The axis of the grid to show.
   *
   * @default "both"
   */
  axis?: "horizontal" | "vertical" | "both";
}

export const ImageCropperSelection = (props: ImageCropperSelectionProps) => {
  const { axis = "both", className, children, ...rest } = props;

  return (
    <ArkImageCropper.Selection
      className={cn(
        "shadow-[0_0_0_9999px_rgb(0_0_0/0.5)]",
        "border-2 border-white/64",
        "backface-visibility-hidden",
        "cursor-move",
        "data-[shape=circle]:rounded-full",
        "outline-none focus-visible:border-(--cropper-accent) focus-visible:ring-(--cropper-accent)/50 focus-visible:ring-[3px]",
        "data-disabled:cursor-default",
        "data-dragging:cursor-grabbing data-dragging:border-white/84",
        className
      )}
      data-slot="image-cropper-selection"
      {...rest}
    >
      {children}

      {(axis === "horizontal" || axis === "both") && (
        <ImageCropperGrid axis="horizontal" />
      )}
      {(axis === "vertical" || axis === "both") && (
        <ImageCropperGrid axis="vertical" />
      )}

      <ImageCropperHandle position="n" />
      <ImageCropperHandle position="e" />
      <ImageCropperHandle position="s" />
      <ImageCropperHandle position="w" />
      <ImageCropperHandle position="ne" />
      <ImageCropperHandle position="se" />
      <ImageCropperHandle position="sw" />
      <ImageCropperHandle position="nw" />
    </ArkImageCropper.Selection>
  );
};

export const ImageCropperHandle = (
  props: React.ComponentProps<typeof ArkImageCropper.Handle>
) => {
  const { className, ...rest } = props;

  return (
    <ArkImageCropper.Handle
      className={cn(
        "absolute flex touch-none items-center justify-center",
        "h-[calc(var(--cropper-handler-size)+8px)] w-[calc(var(--cropper-handler-size)+8px)]",
        "data-disabled:hidden",
        "data-[position=ne]:cursor-nesw-resize data-[position=nw]:cursor-nwse-resize",
        "data-[position=se]:cursor-nwse-resize data-[position=sw]:cursor-nesw-resize",
        "data-[position=n]:cursor-ns-resize data-[position=s]:cursor-ns-resize",
        "data-[position=e]:cursor-ew-resize data-[position=w]:cursor-ew-resize",
        "border-(--cropper-accent)",
        "[&>span]:bg-(--cropper-accent) [&>span]:shadow-[0_1px_3px_rgb(0_0_0/0.3)]",
        "data-[position=nw]:hover:**:scale-110 [&[data-position=nw]_*]:size-(--cropper-handler-size) [&[data-position=nw]_*]:border-t-[length:(--cropper-handler-width)] [&[data-position=nw]_*]:border-l-[length:(--cropper-handler-width)] [&[data-position=nw]_*]:bg-(--cropper-accent)",
        "data-[position=ne]:hover:**:scale-110 [&[data-position=ne]_*]:size-(--cropper-handler-size) [&[data-position=ne]_*]:border-t-[length:(--cropper-handler-width)] [&[data-position=ne]_*]:border-r-[length:(--cropper-handler-width)] [&[data-position=ne]_*]:bg-(--cropper-accent)",
        "data-[position=se]:hover:**:scale-110 [&[data-position=se]_*]:size-(--cropper-handler-size) [&[data-position=se]_*]:border-r-[length:(--cropper-handler-width)] [&[data-position=se]_*]:border-b-[length:(--cropper-handler-width)] [&[data-position=se]_*]:bg-(--cropper-accent)",
        "data-[position=sw]:hover:**:scale-110 [&[data-position=sw]_*]:size-(--cropper-handler-size) [&[data-position=sw]_*]:border-b-[length:(--cropper-handler-width)] [&[data-position=sw]_*]:border-l-[length:(--cropper-handler-width)] [&[data-position=sw]_*]:bg-(--cropper-accent)",
        "[&[data-position=n]_*]: data-[position=n]:hover:**:opacity-100 [&[data-position=n]_*]:size-1.5 [&[data-position=n]_*]:opacity-0",
        "data-[position=s]:hover:**:opacity-100 [&[data-position=s]_*]:size-1.5 [&[data-position=s]_*]:bg-(--cropper-accent) [&[data-position=s]_*]:opacity-0",
        "data-[position=e]:hover:**:opacity-100 [&[data-position=e]_*]:size-1.5 [&[data-position=e]_*]:bg-(--cropper-accent) [&[data-position=e]_*]:opacity-0",
        "data-[position=w]:hover:**:opacity-100 [&[data-position=w]_*]:size-1.5 [&[data-position=w]_*]:bg-(--cropper-accent) [&[data-position=w]_*]:opacity-0",
        className
      )}
      data-slot="image-cropper-handle"
      {...rest}
    >
      <span aria-hidden className="block size-(--cropper-handler-size)" />
    </ArkImageCropper.Handle>
  );
};

export const ImageCropperGrid = (
  props: React.ComponentProps<typeof ArkImageCropper.Grid>
) => {
  const { className, ...rest } = props;

  return (
    <ArkImageCropper.Grid
      className={cn(
        "absolute",
        "opacity-0",
        "pointer-events-none",
        "transition-opacity duration-200",
        "data-[axis=horizontal]:inset-[33.33%_0] data-[axis=horizontal]:border-white/40 data-[axis=horizontal]:border-t data-[axis=horizontal]:border-b",
        "data-[axis=vertical]:inset-0_[33.33%] data-[axis=vertical]:border-white/40 data-[axis=vertical]:border-r data-[axis=vertical]:border-l",
        "data-dragging:opacity-100",
        "data-panning:opacity-100",
        "motion-reduce:transition-none!",
        className
      )}
      data-slot="image-cropper-grid"
      {...rest}
    />
  );
};
