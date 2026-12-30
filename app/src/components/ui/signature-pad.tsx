"use client";

import {
  SignaturePad as ArkSignaturePad,
  useSignaturePadContext,
} from "@ark-ui/react/signature-pad";
import { RotateCcw } from "lucide-react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export const useSignaturePad = useSignaturePadContext;

interface SignaturePadProps
  extends React.ComponentProps<typeof ArkSignaturePad.Root> {
  /** Names the drawing surface, as Ark's `translations.control` does. */
  "aria-label"?: string;
  /** Names the clear button, as Ark's `translations.clearTrigger` does. */
  clearLabel?: string;
  /** Called with the finished strokes whenever they change: drawn or cleared. */
  onPathsChange?: (paths: string[]) => void;
}

export const SignaturePad = (props: SignaturePadProps) => {
  const {
    "aria-label": label,
    className,
    children,
    clearLabel,
    onPathsChange,
    readOnly,
    translations,
    ...rest
  } = props;

  return (
    <ArkSignaturePad.Root
      className={cn(
        "h-40 min-h-40 w-full",
        "flex flex-col gap-1.5",
        "data-disabled:opacity-64 data-disabled:grayscale",
        className
      )}
      data-slot="signature-pad"
      readOnly={readOnly}
      translations={
        label || clearLabel
          ? {
              ...translations,
              ...(clearLabel ? { clearTrigger: clearLabel } : {}),
              ...(label ? { control: label } : {}),
            }
          : translations
      }
      {...rest}
    >
      {onPathsChange ? <PathsWatch onPathsChange={onPathsChange} /> : null}
      <SignaturePadControl>
        <SignaturePadSegment />
        {/* zag's clear works whatever `readOnly` says, so a read-only pad has none. */}
        <SignaturePadClear hidden={readOnly || undefined} />
        <SignaturePadGuide />
      </SignaturePadControl>
      {children}
      {rest.name ? <SignaturePadHiddenInput /> : null}
    </ArkSignaturePad.Root>
  );
};

/** Reports the finished strokes each time they change, after the first look. */
const PathsWatch = (props: { onPathsChange: (paths: string[]) => void }) => {
  const { paths } = useSignaturePadContext();
  const seen = useRef(paths);
  const report = useRef(props.onPathsChange);
  report.current = props.onPathsChange;

  useEffect(() => {
    if (seen.current === paths) {
      return;
    }
    seen.current = paths;
    report.current(paths);
  }, [paths]);

  return null;
};

/**
 * What a form posts under the root's `name`: the drawing as a PNG data URL,
 * empty while there are no strokes. zag's hidden input leaves the value to
 * its author, so it's drawn again each time the strokes change.
 */
const SignaturePadHiddenInput = () => {
  const { getDataUrl, paths } = useSignaturePadContext();
  const [value, setValue] = useState("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: the image changes with the strokes; `getDataUrl` is a new function on every render.
  useEffect(() => {
    let current = true;
    getDataUrl("image/png").then((url) => {
      if (current) {
        setValue(url);
      }
    });
    return () => {
      current = false;
    };
  }, [paths]);

  return <ArkSignaturePad.HiddenInput value={value} />;
};

const SignaturePadControl = (
  props: React.ComponentProps<typeof ArkSignaturePad.Control>
) => {
  const { className, ...rest } = props;
  return (
    <ArkSignaturePad.Control
      className={cn(
        "relative",
        "size-full min-h-0 min-w-0",
        "flex flex-col",
        "bg-muted/64",
        "rounded-xl border shadow-xs/5",
        "data-disabled:cursor-not-allowed",
        className
      )}
      data-slot="signature-pad-control"
      {...rest}
    />
  );
};

const SignaturePadSegment = (
  props: React.ComponentProps<typeof ArkSignaturePad.Segment>
) => {
  const { className, ...rest } = props;
  return (
    <ArkSignaturePad.Segment
      className={cn(
        "size-full",
        "min-h-0",
        "fill-foreground",
        "touch-none",
        className
      )}
      data-slot="signature-pad-segment"
      {...rest}
    />
  );
};

const SignaturePadClear = (
  props: React.ComponentProps<typeof ArkSignaturePad.ClearTrigger>
) => {
  const { className, ...rest } = props;

  return (
    <ArkSignaturePad.ClearTrigger
      asChild
      className={cn(
        "absolute inset-e-2 top-2",
        "bg-muted",
        "text-muted-foreground",
        className
      )}
      data-slot="signature-pad-clear"
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        // zag refocuses this button, which hides once the pad is empty:
        // focus stays on the pad instead of falling to the page.
        event.currentTarget
          .closest<HTMLElement>("[data-slot=signature-pad-control]")
          ?.focus();
      }}
      {...rest}
    >
      <Button size="icon-sm" variant="ghost">
        <RotateCcw />
      </Button>
    </ArkSignaturePad.ClearTrigger>
  );
};

const SignaturePadGuide = (
  props: React.ComponentProps<typeof ArkSignaturePad.Guide>
) => {
  const { className, ...rest } = props;

  return (
    <ArkSignaturePad.Guide
      className={cn(
        "absolute inset-x-6 bottom-6",
        "border-input border-b-2 border-dashed",
        "pointer-events-none",
        className
      )}
      data-slot="signature-pad-guide"
      {...rest}
    />
  );
};
