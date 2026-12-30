"use client";

import type React from "react";
import { tv, type VariantProps } from "tailwind-variants";
import { cn } from "@/lib/utils";
import { createPolymorphic } from "@/lib/as-child";

const ark = {
  div: createPolymorphic("div"),
  span: createPolymorphic("span"),
};

export const announcementVariants = tv({
  base: [
    "group/announcement",
    "relative",
    "inline-flex min-w-0 max-w-full items-center gap-2",
    "py-0.5 ps-3 pe-3",
    "bg-input/4",
    "rounded-2xl border border-input",
    "transition-colors",
    "outline-none focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/32",
    "[&_svg]:size-3.5 [&_svg]:shrink-0",
    "has-data-[slot=badge]:ps-0.5",
    "[button&,a&]:cursor-pointer",
    "[&>svg]:text-muted-foreground",
    "[a&]:hover:bg-input/12",
    "**:data-[slot=badge]:h-6.5 **:data-[slot=badge]:rounded-xl **:data-[slot=badge]:px-2 **:data-[slot=badge]:sm:text-xs",
    "[button&,a&]:pointer-coarse:after:absolute [button&,a&]:pointer-coarse:after:size-full [button&,a&]:pointer-coarse:after:min-h-11 [button&,a&]:pointer-coarse:after:min-w-11",
    "motion-reduce:transition-none!",
  ],
});

interface AnnouncementProps
  extends React.ComponentProps<typeof ark.div>,
    VariantProps<typeof announcementVariants> {
  /**
   * The ARIA role of the announcement. With `asChild` it has none: the
   * link or button it renders as keeps its own.
   *
   * @default "status"
   */
  role?: "status" | "alert";
}

export const Announcement = (props: AnnouncementProps) => {
  const { asChild, className, role, ...rest } = props;

  return (
    <ark.div
      asChild={asChild}
      className={cn(announcementVariants(), className)}
      data-slot="announcement"
      role={role ?? (asChild ? undefined : "status")}
      {...rest}
    />
  );
};

export const AnnouncementTitle = (
  props: React.ComponentProps<typeof ark.span>
) => {
  const { className, ...rest } = props;

  return (
    <ark.span
      className={cn(
        "min-w-0",
        "inline-flex flex-1 items-center gap-1",
        // Text alone is laid out as a block, where `truncate` can end it in
        // an ellipsis: a flex container wraps bare text in an anonymous item
        // that is clipped mid-word. Beside an icon or a span, give the text a
        // `truncate` span of its own.
        "[&:not(:has(>*))]:block",
        "select-none truncate font-medium text-sm",
        className
      )}
      data-slot="announcement-title"
      {...rest}
    />
  );
};
