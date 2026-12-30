"use client";

import {
  Clipboard as ArkClipboard,
  useClipboard as useArkClipboard,
  useClipboardContext as useArkClipboardContext,
} from "@ark-ui/react/clipboard";
import { CheckIcon, ClipboardIcon } from "lucide-react";
import type React from "react";
import { tv, type VariantProps } from "tailwind-variants";
import { cn } from "@/lib/utils";

export const useClipboard = useArkClipboard;
export const useClipboardContext = useArkClipboardContext;
export const ClipboardContext = ArkClipboard.Context;

const clipboardControlClassName = "flex flex-wrap items-center gap-2";

interface ClipboardProps
  extends React.ComponentProps<typeof ArkClipboard.Root> {
  /**
   * Class names on the root. `className` is applied to the baked control.
   */
  rootClassName?: string;
}

export const Clipboard = (props: ClipboardProps) => {
  const { rootClassName, className, children, ...rest } = props;

  return (
    <ArkClipboard.Root
      className={cn(rootClassName)}
      data-slot="clipboard"
      {...rest}
    >
      <ArkClipboard.Control
        className={cn(clipboardControlClassName, className)}
        data-slot="clipboard-control"
      >
        {children}
      </ArkClipboard.Control>
    </ArkClipboard.Root>
  );
};

export const ClipboardRootProvider = (
  props: React.ComponentProps<typeof ArkClipboard.RootProvider> & {
    /**
     * Class names on the root. `className` is applied to the baked control.
     */
    rootClassName?: string;
  }
) => {
  const { rootClassName, className, children, ...rest } = props;

  return (
    <ArkClipboard.RootProvider
      className={cn(rootClassName)}
      data-slot="clipboard"
      {...rest}
    >
      <ArkClipboard.Control
        className={cn(clipboardControlClassName, className)}
        data-slot="clipboard-control"
      >
        {children}
      </ArkClipboard.Control>
    </ArkClipboard.RootProvider>
  );
};

export const ClipboardLabel = (
  props: React.ComponentProps<typeof ArkClipboard.Label>
) => {
  const { className, ...rest } = props;

  return (
    <ArkClipboard.Label
      className={cn("w-full font-medium text-sm", className)}
      data-slot="clipboard-label"
      {...rest}
    />
  );
};

export const ClipboardTrigger = (
  props: React.ComponentProps<typeof ArkClipboard.Trigger>
) => <ArkClipboard.Trigger data-slot="clipboard-trigger" {...props} />;

// The project's Input styling, on Ark's input: no Input file to install.
const clipboardInputClassName =
  "dark:bg-input/30 border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive dark:aria-invalid:border-destructive/50 disabled:bg-input/50 dark:disabled:bg-input/80 h-8 rounded-lg border bg-transparent px-2.5 py-1 text-base transition-colors file:h-6 file:text-sm file:font-medium focus-visible:ring-3 aria-invalid:ring-3 md:text-sm w-full min-w-0 outline-none file:inline-flex file:border-0 file:bg-transparent file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

export const ClipboardInput = (
  props: React.ComponentProps<typeof ArkClipboard.Input>
) => {
  const { asChild, className, ...rest } = props;

  return (
    <ArkClipboard.Input
      asChild={asChild}
      // With `asChild` the child brings its own look (an input group's
      // input): classes merged onto it aren't resolved against its own.
      className={cn(!asChild && clipboardInputClassName, className)}
      data-slot="clipboard-input"
      {...rest}
    />
  );
};

export const clipboardValueVariants = tv({
  base: [
    "inline-flex items-center",
    "px-3",
    "bg-transparent dark:bg-input/30",
    "text-base md:text-sm",
    "rounded-lg border border-input shadow-sm/5",
  ],
  defaultVariants: {
    size: "md",
  },
  variants: {
    // biome-ignore assist/source/useSortedKeys: Input-matching size scale
    size: {
      xs: "h-6",
      sm: "h-7",
      md: "h-8",
      lg: "h-9",
      xl: "h-10",
    },
  },
});

interface ClipboardValueProps
  extends React.ComponentProps<typeof ArkClipboard.ValueText>,
    VariantProps<typeof clipboardValueVariants> {}

export const ClipboardValue = (props: ClipboardValueProps) => {
  const { size, className, ...rest } = props;

  return (
    <ArkClipboard.ValueText
      className={cn(clipboardValueVariants({ size }), className)}
      data-slot="clipboard-value"
      {...rest}
    />
  );
};

export const ClipboardIndicator = (
  props: React.ComponentProps<typeof ArkClipboard.Indicator>
) => {
  const {
    copied = <CheckIcon aria-hidden="true" />,
    className,
    children,
    ...rest
  } = props;

  return (
    <ArkClipboard.Indicator
      className={cn("pointer-events-none", className)}
      copied={copied}
      data-slot="clipboard-indicator"
      {...rest}
    >
      {children ?? <ClipboardIcon aria-hidden="true" />}
    </ArkClipboard.Indicator>
  );
};
