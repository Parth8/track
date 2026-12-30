"use client";

import { CheckIcon, ChevronRightIcon } from "lucide-react";
import { Menubar as MenubarPrimitive } from "radix-ui";
import type React from "react";
import { cn } from "@/lib/utils";

export const Menubar = (
  props: React.ComponentProps<typeof MenubarPrimitive.Root>
) => {
  const { className, ...rest } = props;

  return (
    <MenubarPrimitive.Root
      aria-label="Menu bar"
      className={cn("h-8 gap-0.5 rounded-lg border p-[3px] flex items-center", className)}
      data-slot="menubar"
      {...rest}
    />
  );
};

export const MenubarMenu = (
  props: React.ComponentProps<typeof MenubarPrimitive.Menu>
) => <MenubarPrimitive.Menu data-slot="menubar-menu" {...props} />;

export const MenubarGroup = (
  props: React.ComponentProps<typeof MenubarPrimitive.Group>
) => <MenubarPrimitive.Group data-slot="menubar-group" {...props} />;

export const MenubarPortal = (
  props: React.ComponentProps<typeof MenubarPrimitive.Portal>
) => <MenubarPrimitive.Portal data-slot="menubar-portal" {...props} />;

export const MenubarRadioGroup = (
  props: React.ComponentProps<typeof MenubarPrimitive.RadioGroup>
) => <MenubarPrimitive.RadioGroup data-slot="menubar-radio-group" {...props} />;

export const MenubarTrigger = (
  props: React.ComponentProps<typeof MenubarPrimitive.Trigger>
) => {
  const { className, ...rest } = props;

  return (
    <MenubarPrimitive.Trigger
      className={cn(
        "hover:bg-muted aria-expanded:bg-muted rounded-sm px-1.5 py-[2px] text-sm font-medium flex select-none items-center outline-hidden",
        className
      )}
      data-slot="menubar-trigger"
      {...rest}
    />
  );
};

export const MenubarContent = (
  props: React.ComponentProps<typeof MenubarPrimitive.Content>
) => {
  const {
    className,
    align = "start",
    alignOffset = -4,
    sideOffset = 8,
    ...rest
  } = props;

  return (
    <MenubarPortal>
      <MenubarPrimitive.Content
        align={align}
        alignOffset={alignOffset}
        className={cn(
          "bg-popover text-popover-foreground data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 ring-foreground/10 min-w-36 rounded-lg p-1 shadow-md ring-1 duration-100 cn-menu-target cn-menu-translucent z-50 origin-(--radix-menubar-content-transform-origin) overflow-hidden",
          className
        )}
        data-slot="menubar-content"
        sideOffset={sideOffset}
        {...rest}
      />
    </MenubarPortal>
  );
};

export const MenubarItem = (
  props: React.ComponentProps<typeof MenubarPrimitive.Item> & {
    /** Indents it to line up with items that have an icon or indicator. */
    inset?: boolean;
    variant?: "default" | "destructive";
  }
) => {
  const { className, inset, variant = "default", ...rest } = props;

  return (
    <MenubarPrimitive.Item
      className={cn(
        "focus:bg-accent focus:text-accent-foreground data-hovered:bg-accent data-hovered:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 dark:data-[variant=destructive]:focus:bg-destructive/20 data-[variant=destructive]:focus:text-destructive data-[variant=destructive]:*:[svg]:text-destructive! not-data-[variant=destructive]:focus:**:text-accent-foreground not-data-[variant=destructive]:data-hovered:**:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground gap-1.5 rounded-md px-1.5 py-1 text-sm data-disabled:opacity-50 data-inset:ps-7 [&_svg:not([class*='size-'])]:size-4 group/menubar-item relative flex cursor-default select-none items-center outline-hidden data-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      data-inset={inset}
      data-slot="menubar-item"
      data-variant={variant}
      {...rest}
    />
  );
};

export const MenubarCheckboxItem = (
  props: React.ComponentProps<typeof MenubarPrimitive.CheckboxItem> & {
    /** Indents it to line up with items that have an icon or indicator. */
    inset?: boolean;
  }
) => {
  const { className, children, checked, inset, ...rest } = props;

  return (
    <MenubarPrimitive.CheckboxItem
      checked={checked}
      className={cn(
        "focus:bg-accent focus:text-accent-foreground data-hovered:bg-accent data-hovered:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground focus:**:text-accent-foreground gap-1.5 rounded-md py-1 pe-1.5 ps-7 text-sm data-inset:ps-7 relative flex cursor-default select-none items-center outline-hidden data-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      data-inset={inset}
      data-slot="menubar-checkbox-item"
      {...rest}
    >
      <span className="start-1.5 size-4 [&_svg:not([class*='size-'])]:size-4 pointer-events-none absolute flex items-center justify-center">
        <MenubarPrimitive.ItemIndicator>
          <CheckIcon aria-hidden="true" />
        </MenubarPrimitive.ItemIndicator>
      </span>
      {children}
    </MenubarPrimitive.CheckboxItem>
  );
};

export const MenubarRadioItem = (
  props: React.ComponentProps<typeof MenubarPrimitive.RadioItem> & {
    /** Indents it to line up with items that have an icon or indicator. */
    inset?: boolean;
  }
) => {
  const { className, children, inset, ...rest } = props;

  return (
    <MenubarPrimitive.RadioItem
      className={cn(
        "focus:bg-accent focus:text-accent-foreground data-hovered:bg-accent data-hovered:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground focus:**:text-accent-foreground gap-1.5 rounded-md py-1 pe-1.5 ps-7 text-sm data-disabled:opacity-50 data-inset:ps-7 [&_svg:not([class*='size-'])]:size-4 relative flex cursor-default select-none items-center outline-hidden data-disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className
      )}
      data-inset={inset}
      data-slot="menubar-radio-item"
      {...rest}
    >
      <span className="start-1.5 size-4 [&_svg:not([class*='size-'])]:size-4 pointer-events-none absolute flex items-center justify-center">
        <MenubarPrimitive.ItemIndicator>
          <CheckIcon aria-hidden="true" />
        </MenubarPrimitive.ItemIndicator>
      </span>
      {children}
    </MenubarPrimitive.RadioItem>
  );
};

export const MenubarLabel = (
  props: React.ComponentProps<typeof MenubarPrimitive.Label> & {
    /** Indents it to line up with items that have an icon or indicator. */
    inset?: boolean;
  }
) => {
  const { className, inset, ...rest } = props;

  return (
    <MenubarPrimitive.Label
      className={cn("px-1.5 py-1 text-sm font-medium data-inset:ps-7", className)}
      data-inset={inset}
      data-slot="menubar-label"
      {...rest}
    />
  );
};

export const MenubarSeparator = (
  props: React.ComponentProps<typeof MenubarPrimitive.Separator>
) => {
  const { className, ...rest } = props;

  return (
    <MenubarPrimitive.Separator
      className={cn("bg-border -mx-1 my-1 h-px", className)}
      data-slot="menubar-separator"
      {...rest}
    />
  );
};

export const MenubarShortcut = (props: React.ComponentProps<"span">) => {
  const { className, ...rest } = props;

  return (
    <span
      className={cn("text-muted-foreground group-focus/menubar-item:text-accent-foreground text-xs tracking-widest ms-auto", className)}
      data-slot="menubar-shortcut"
      {...rest}
    />
  );
};

export const MenubarSub = (
  props: React.ComponentProps<typeof MenubarPrimitive.Sub>
) => <MenubarPrimitive.Sub data-slot="menubar-sub" {...props} />;

export const MenubarSubTrigger = (
  props: React.ComponentProps<typeof MenubarPrimitive.SubTrigger> & {
    /** Indents it to line up with items that have an icon or indicator. */
    inset?: boolean;
  }
) => {
  const { className, inset, children, ...rest } = props;

  return (
    <MenubarPrimitive.SubTrigger
      className={cn(
        "focus:bg-accent focus:text-accent-foreground data-hovered:bg-accent data-hovered:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground gap-1.5 rounded-md px-1.5 py-1 text-sm data-inset:ps-7 [&_svg:not([class*='size-'])]:size-4 flex cursor-default select-none items-center outline-none",
        className
      )}
      data-inset={inset}
      data-slot="menubar-sub-trigger"
      {...rest}
    >
      {children}
      <ChevronRightIcon
        aria-hidden="true"
        className="cn-rtl-flip ms-auto size-4 rtl:rotate-180"
      />
    </MenubarPrimitive.SubTrigger>
  );
};

export const MenubarSubContent = (
  props: React.ComponentProps<typeof MenubarPrimitive.SubContent>
) => {
  const { className, ...rest } = props;

  return (
    <MenubarPrimitive.SubContent
      className={cn(
        "bg-popover text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 ring-foreground/10 min-w-32 rounded-lg p-1 shadow-lg ring-1 duration-100 cn-menu-target cn-menu-translucent z-50 origin-(--radix-menubar-content-transform-origin) overflow-hidden",
        className
      )}
      data-slot="menubar-sub-content"
      {...rest}
    />
  );
};
