"use client";

import type * as React from "react";
import { cn } from "@/lib/utils";
import { createPolymorphic } from "@/lib/as-child";

const ark = {
  div: createPolymorphic("div"),
  footer: createPolymorphic("footer"),
  h2: createPolymorphic("h2"),
  header: createPolymorphic("header"),
  section: createPolymorphic("section"),
};

export const Frame = (props: React.ComponentProps<typeof ark.section>) => {
  const { className, ...rest } = props;

  return (
    // A `section`, so the `header` and `footer` inside belong to this frame
    // instead of becoming the page's banner and contentinfo landmarks.
    <ark.section
      className={cn(
        "relative",
        "p-1",
        "flex flex-col",
        "bg-muted/72",
        "rounded-2xl",
        "*:[[data-slot=frame-panel]+[data-slot=frame-panel]]:mt-1",
        className
      )}
      data-slot="frame"
      {...rest}
    />
  );
};

export const FramePanel = (props: React.ComponentProps<typeof ark.div>) => {
  const { className, ...rest } = props;

  return (
    <ark.div
      className={cn(
        "relative",
        "p-5",
        "bg-background",
        "rounded-xl border shadow-xs/5",
        className
      )}
      data-slot="frame-panel"
      {...rest}
    />
  );
};

interface FrameHeaderProps extends React.ComponentProps<typeof ark.header> {
  /**
   * The section's description, rendered as `FrameDescription`
   */
  description?: string;
  /**
   * The section's title, rendered as `FrameTitle`
   */
  title?: string;
}

export const FrameHeader = (props: FrameHeaderProps) => {
  const { title, description, className, children, ...rest } = props;

  return (
    <ark.header
      className={cn("flex flex-col", "px-5 py-4", className)}
      data-slot="frame-panel-header"
      {...rest}
    >
      {!!title && <FrameTitle>{title}</FrameTitle>}

      {!title && typeof children === "string" ? (
        <FrameTitle>{children}</FrameTitle>
      ) : null}

      {!!description && <FrameDescription>{description}</FrameDescription>}

      {!title && typeof children === "string" ? null : children}
    </ark.header>
  );
};

export const FrameTitle = (props: React.ComponentProps<typeof ark.h2>) => {
  const { className, ...rest } = props;

  return (
    // An `h2`, so the title is in the page's heading outline. `asChild` with
    // another heading element changes the level.
    <ark.h2
      className={cn("font-semibold text-sm", className)}
      data-slot="frame-panel-title"
      {...rest}
    />
  );
};

export const FrameDescription = (
  props: React.ComponentProps<typeof ark.div>
) => {
  const { className, ...rest } = props;

  return (
    <ark.div
      className={cn("text-muted-foreground text-sm", className)}
      data-slot="frame-panel-description"
      {...rest}
    />
  );
};

export const FrameFooter = (props: React.ComponentProps<typeof ark.footer>) => {
  const { className, ...rest } = props;

  return (
    <ark.footer
      className={cn("px-5 py-4", className)}
      data-slot="frame-panel-footer"
      {...rest}
    />
  );
};
