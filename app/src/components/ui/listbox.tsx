"use client";

import { createListCollection } from "@ark-ui/react/collection";
import { ark } from "@ark-ui/react/factory";
import {
  Listbox as ArkListbox,
  useListboxContext,
} from "@ark-ui/react/listbox";
import { CheckIcon } from "lucide-react";
import React from "react";
import { tv, type VariantProps } from "tailwind-variants";
import { cn } from "@/lib/utils";

export const useListbox = useListboxContext;

const ArkListboxRoot: ArkListbox.RootComponent = (props) => {
  const { className, ...rest } = props;

  return (
    <ArkListbox.Root
      className={cn(
        "w-full",
        "flex flex-col gap-1.5",
        "text-foreground",
        className
      )}
      data-slot="listbox"
      {...rest}
    />
  );
};

export const ListboxLabel = (
  props: React.ComponentProps<typeof ArkListbox.Label>
) => {
  const { className, ...rest } = props;
  // In UI SDK's `ListboxGroup`, the label names the group.
  if (React.useContext(GroupContext)) {
    return (
      <ListboxItemGroupLabel
        className={className}
        {...(rest as React.ComponentProps<typeof ArkListbox.ItemGroupLabel>)}
      />
    );
  }

  return (
    <ArkListbox.Label
      className={cn("font-medium text-sm", className)}
      data-slot="listbox-label"
      {...rest}
    />
  );
};

export const ListboxContent = (
  props: React.ComponentProps<typeof ArkListbox.Content>
) => {
  const {
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    className,
    ...rest
  } = props;

  return (
    <ArkListbox.Content
      aria-label={ariaLabel}
      // zag points the list at its Label part (`ListboxLabel`). When
      // `aria-label` names the list instead, drop that reference to a label
      // that isn't there: zag keeps its own value over an `undefined` prop,
      // not over `null`, which the markup leaves out.
      aria-labelledby={
        ariaLabelledBy ?? (ariaLabel ? (null as unknown as string) : undefined)
      }
      className={cn(
        "w-full",
        "flex flex-col gap-1",
        "outline-hidden",
        "overflow-hidden",
        "data-[orientation=horizontal]:max-h-none data-[orientation=horizontal]:flex-row",
        className
      )}
      data-slot="listbox-content"
      {...rest}
    />
  );
};

const listboxItemVariants = tv({
  base: [
    "group/listbox-item",
    "relative",
    "flex items-center gap-2",
    "px-2.5 py-2",
    "rounded-xl",
    "select-none text-sm",
    "cursor-pointer",
    "outline-hidden",
    "data-disabled:pointer-events-none data-disabled:opacity-64",
    "[&_svg:not([class*='size-'])]:size-3.5 [&_svg:not([class*='text-'])]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  defaultVariants: {
    variant: "default",
  },
  variants: {
    variant: {
      default: [
        "text-popover-foreground",
        "data-[state=checked]:bg-accent data-[state=checked]:text-accent-foreground",
        "hover:bg-accent hover:text-accent-foreground",
        "data-highlighted:bg-accent data-highlighted:text-accent-foreground",
      ],
      destructive: [
        "text-destructive dark:text-destructive-foreground",
        "hover:bg-destructive/10 dark:hover:bg-destructive-foreground/10",
        "data-highlighted:bg-destructive/10 dark:data-highlighted:bg-destructive-foreground/10",
        "**:[svg]:text-destructive! dark:**:[svg]:text-destructive-foreground!",
      ],
    },
  },
});

interface ListboxItemProps
  extends React.ComponentProps<typeof ArkListbox.Item>,
    VariantProps<typeof listboxItemVariants> {}

const ArkListboxItem = (props: ListboxItemProps) => {
  const { variant = "default", className, ...rest } = props;

  return (
    <ArkListbox.Item
      className={cn(listboxItemVariants({ variant }), className)}
      data-slot="listbox-item"
      data-variant={variant}
      {...rest}
    />
  );
};

export const ListboxItemText = (
  props: React.ComponentProps<typeof ArkListbox.ItemText>
) => {
  const { className, ...rest } = props;

  return (
    <ArkListbox.ItemText
      className={cn(
        "min-w-0",
        "flex-1",
        "text-ellipsis whitespace-nowrap",
        "overflow-hidden",
        className
      )}
      data-slot="listbox-item-text"
      {...rest}
    />
  );
};

interface ListboxItemGroupProps
  extends React.ComponentProps<typeof ArkListbox.ItemGroup> {
  /**
   * The heading of the listbox item group.
   */
  heading?: string;
}

export const ListboxItemGroup = (props: ListboxItemGroupProps) => {
  const { heading, className, children, ...rest } = props;

  return (
    <ArkListbox.ItemGroup
      className={cn("flex flex-col gap-1", className)}
      data-slot="listbox-item-group"
      {...rest}
    >
      {!!heading && <ListboxItemGroupLabel>{heading}</ListboxItemGroupLabel>}
      {children}
    </ArkListbox.ItemGroup>
  );
};

export const ListboxItemGroupLabel = (
  props: React.ComponentProps<typeof ArkListbox.ItemGroupLabel>
) => {
  const { className, ...rest } = props;
  return (
    <ArkListbox.ItemGroupLabel
      className={cn(
        "px-2.5 py-2",
        "font-medium text-muted-foreground",
        "pointer-events-none",
        className
      )}
      data-slot="listbox-item-group-label"
      {...rest}
    />
  );
};

export const ListboxValueText = (
  props: React.ComponentProps<typeof ArkListbox.ValueText>
) => {
  const { className, ...rest } = props;

  return (
    <ArkListbox.ValueText
      className={cn("font-normal", className)}
      data-slot="listbox-value-text"
      {...rest}
    />
  );
};

export const ListboxItemIndicator = (
  props: React.ComponentProps<typeof ArkListbox.ItemIndicator>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkListbox.ItemIndicator
      className={cn(
        "flex shrink-0 items-center justify-center",
        "[&_svg]:text-primary!",
        "zoom-in-95 fade-in-0 animate-in",
        "motion-reduce:animate-none!",
        className
      )}
      data-slot="listbox-item-indicator"
      {...rest}
    >
      {children ?? <CheckIcon />}
    </ArkListbox.ItemIndicator>
  );
};

export const ListboxEmpty = (
  props: React.ComponentProps<typeof ArkListbox.Empty>
) => {
  const { className, ...rest } = props;

  return (
    <ArkListbox.Empty
      className={cn(
        "px-2 py-1.5",
        "text-center text-muted-foreground text-sm",
        className
      )}
      data-slot="listbox-empty"
      {...rest}
    />
  );
};

// The menu's shortcut styling, without the menu to install.
export const ListboxShortcut = (
  props: React.ComponentProps<typeof ark.span>
) => {
  const { className, ...rest } = props;

  return (
    <ark.span
      className={cn("text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground group-data-hovered/dropdown-menu-item:text-accent-foreground group-data-highlighted/dropdown-menu-item:text-accent-foreground ms-auto text-xs tracking-widest", className)}
      data-slot="listbox-shortcut"
      {...rest}
    />
  );
};

/*
 * UI SDK's listbox, on Ark's: without a `collection`, the options are the
 * children, each a `ListboxItem` with its `value` and `label`, and the list
 * builds Ark's collection from them in the order they stand on the page.
 * The value is UI SDK's too: one value or `null`, or a list with
 * `multiple`, and `onValueChange` gets it. `activation="automatic"` (the
 * default for one value) selects the option the keys move to.
 */

/** An option as data, for `items`. */
export interface ListboxListItem {
  disabled?: boolean;
  label: string;
  value: string;
}

/** Focuses a listbox from anywhere: pass it as the listbox's `controller`. */
export interface ListboxController {
  /** Focuses the list, on its highlighted option. */
  focus: () => void;
}

/** The list each controller focuses, set by the listbox it's passed to. */
const controlledLists = new WeakMap<ListboxController, HTMLElement>();

/** Makes a controller: `useState(createListboxController)`. The type argument is UI SDK's option type, unused here. */
export const createListboxController = <_T = string>(): ListboxController => {
  const controller: ListboxController = {
    focus: () => controlledLists.get(controller)?.focus(),
  };
  return controller;
};

type ListboxValue<Multiple extends boolean | undefined> = Multiple extends true
  ? string[]
  : string | null;

type ListboxDataProps<Multiple extends boolean | undefined = false> = Omit<
  React.ComponentProps<typeof ArkListbox.Root>,
  | "collection"
  | "defaultValue"
  | "onValueChange"
  | "selectOnHighlight"
  | "selectionMode"
  | "value"
> & {
  /** Whether the keys select the option they move to. */
  activation?: "automatic" | "manual";
  controller?: ListboxController;
  defaultValue?: ListboxValue<Multiple>;
  /** The options as data; the list draws them when it has no children. */
  items?: readonly (ListboxListItem | string)[];
  /** Whether several options can be selected. */
  multiple?: Multiple;
  /**
   * Whether the list keeps focus while the highlight moves through the
   * options. Ark's always does (`aria-activedescendant`), so it's taken and
   * changes nothing.
   */
  virtualFocus?: boolean;
  /** Called when the selection changes, with the new value. */
  onValueChange?: (value: ListboxValue<Multiple>) => void;
  value?: ListboxValue<Multiple>;
};

/** The options of a listbox drawn from its children, by value. */
const OptionsContext = React.createContext<{
  register: (option: ListboxListItem) => () => void;
} | null>(null);

/** Whether a label is a UI SDK group's. */
const GroupContext = React.createContext(false);

const listOf = (value: string | string[] | null | undefined) => {
  if (value === undefined) {
    return;
  }
  if (value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
};

const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index]);

const ListboxFromChildren = <Multiple extends boolean | undefined = false>(
  props: ListboxDataProps<Multiple>
) => {
  const {
    "aria-describedby": ariaDescribedBy,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    activation,
    children,
    className,
    controller,
    defaultValue,
    items,
    multiple,
    onValueChange,
    value,
    virtualFocus: _virtualFocus,
    ...rest
  } = props;
  const options = React.useRef(new Map<string, ListboxListItem>());
  const [version, bump] = React.useReducer((n: number) => n + 1, 0);
  const [order, setOrder] = React.useState<string[]>([]);
  const list = React.useRef<HTMLDivElement>(null);
  const register = React.useCallback((option: ListboxListItem) => {
    options.current.set(option.value, option);
    bump();
    return () => {
      options.current.delete(option.value);
      bump();
    };
  }, []);
  // The collection follows the options as they stand on the page.
  React.useLayoutEffect(() => {
    const values = [
      ...(list.current?.querySelectorAll<HTMLElement>(
        '[data-scope="listbox"][data-part="item"][data-value]'
      ) ?? []),
    ].map((option) => option.dataset.value ?? "");
    setOrder((previous) => (sameList(previous, values) ? previous : values));
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` says the options changed.
  const collection = React.useMemo(
    () =>
      createListCollection<ListboxListItem>({
        isItemDisabled: (option) => Boolean(option.disabled),
        items: order.map(
          (each) => options.current.get(each) ?? { label: each, value: each }
        ),
      }),
    [order, version]
  );
  const context = React.useMemo(() => ({ register }), [register]);
  const content = (element: HTMLDivElement | null) => {
    list.current = element;
    if (controller && element) {
      controlledLists.set(controller, element);
    }
  };

  return (
    <OptionsContext.Provider value={context}>
      <ArkListboxRoot
        collection={collection}
        defaultValue={listOf(defaultValue)}
        onValueChange={(details) =>
          onValueChange?.(
            (multiple
              ? details.value
              : (details.value[0] ?? null)) as ListboxValue<Multiple>
          )
        }
        selectionMode={multiple ? "multiple" : "single"}
        selectOnHighlight={
          activation === "automatic" || (activation === undefined && !multiple)
        }
        value={listOf(value)}
        {...rest}
      >
        <ListboxContent
          aria-describedby={ariaDescribedBy}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          className={className}
          ref={content}
        >
          {children ??
            items?.map((item) => {
              const option =
                typeof item === "string" ? { label: item, value: item } : item;
              return (
                <ListboxItem
                  disabled={option.disabled}
                  key={option.value}
                  label={option.label}
                  value={option.value}
                >
                  <ListboxItemText>{option.label}</ListboxItemText>
                  <ListboxItemIndicator />
                </ListboxItem>
              );
            })}
        </ListboxContent>
      </ArkListboxRoot>
    </OptionsContext.Provider>
  );
};

/**
 * The listbox. Without a `collection` it's UI SDK's: the options are its
 * children and the handler gets the new value. With one, it's Ark's root,
 * around a `ListboxContent`.
 */
export const Listbox = ((props: {
  /** The options as Ark's list collection. Given one, it's Ark's root, around a `ListboxContent`. */
  collection?: unknown;
}) =>
  props.collection ? (
    <ArkListboxRoot
      {...(props as React.ComponentProps<typeof ArkListboxRoot>)}
    />
  ) : (
    <ListboxFromChildren {...(props as ListboxDataProps)} />
  )) as ArkListbox.RootComponent &
  (<Multiple extends boolean | undefined = false>(
    props: ListboxDataProps<Multiple>
  ) => React.JSX.Element);

type ListboxDataItemProps = Omit<ListboxItemProps, "item"> & {
  disabled?: boolean;
  /** What the option is called, for typing to it; its text by default. */
  label?: string;
  value: string;
};

/** UI SDK's option: found by its `value`, marked `data-selected` while chosen. */
const ListboxDataItem = (props: ListboxDataItemProps) => {
  const { children, disabled, label, value, ...rest } = props;
  const options = React.useContext(OptionsContext);
  const own = label ?? (typeof children === "string" ? children : value);
  React.useLayoutEffect(
    () => options?.register({ disabled, label: own, value }),
    [disabled, options, own, value]
  );
  const item = { disabled, label: own, value };
  const { selected } = useListboxContext().getItemState({ item });

  return (
    <ArkListboxItem
      data-selected={selected ? "" : undefined}
      item={item}
      {...rest}
    >
      {children}
    </ArkListboxItem>
  );
};

/**
 * An option. Given a `value` it's UI SDK's, in a listbox drawn from its
 * children; given an `item`, Ark's.
 */
export const ListboxItem = (props: ListboxItemProps | ListboxDataItemProps) =>
  "item" in props && props.item !== undefined ? (
    <ArkListboxItem {...props} />
  ) : (
    <ListboxDataItem {...(props as ListboxDataItemProps)} />
  );

/** UI SDK's group of options; its `ListboxLabel` names it. */
export const ListboxGroup = (
  props: React.ComponentProps<typeof ArkListbox.ItemGroup>
) => (
  <GroupContext.Provider value>
    <ListboxItemGroup {...props} />
  </GroupContext.Provider>
);
