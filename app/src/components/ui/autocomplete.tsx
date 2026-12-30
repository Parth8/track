"use client";

import { createListCollection } from "@ark-ui/react/collection";
import {
  Combobox as ArkCombobox,
  type ComboboxList as ArkComboboxList,
  useCombobox as useArkCombobox,
  useComboboxContext as useArkComboboxContext,
} from "@ark-ui/react/combobox";
import { Portal } from "@ark-ui/react/portal";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import React from "react";
import { cn } from "@/lib/utils";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Separator } from "@/components/ui/separator";

// Built on Ark's combobox, styled as the Combobox component is: this base's
// Combobox has another API, and the autocomplete installs without replacing it.

export const useAutocomplete = useArkCombobox;
export const useAutocompleteContext = useArkComboboxContext;
export const AutocompleteContext: typeof ArkCombobox.Context =
  ArkCombobox.Context;

export const AutocompleteRootProvider: ArkCombobox.RootProviderComponent = (
  props
) => {
  const { lazyMount = true, unmountOnExit = true, ...rest } = props;

  return (
    <ArkCombobox.RootProvider
      data-slot="autocomplete"
      lazyMount={lazyMount}
      unmountOnExit={unmountOnExit}
      {...rest}
    />
  );
};

const ArkAutocompleteRoot: ArkCombobox.RootComponent = (props) => {
  const {
    openOnClick = true,
    lazyMount = true,
    unmountOnExit = true,
    ...rest
  } = props;

  return (
    <ArkCombobox.Root
      allowCustomValue
      data-slot="autocomplete"
      inputBehavior="autocomplete"
      lazyMount={lazyMount}
      openOnClick={openOnClick}
      unmountOnExit={unmountOnExit}
      {...rest}
    />
  );
};

export const AutocompleteControl = (
  props: React.ComponentProps<typeof ArkCombobox.Control>
) => {
  const { className, ...rest } = props;

  return (
    <ArkCombobox.Control
      className={cn(
        "group/combobox-control",
        "relative flex flex-wrap items-center gap-1",
        className
      )}
      data-slot="autocomplete-control"
      {...rest}
    />
  );
};

type AutocompleteInputSize = "sm" | "md" | "lg";

// The control's height for each size, on this base's InputGroup.
const inputGroupSizeClassName: Record<AutocompleteInputSize, string> = {
  lg: "h-9",
  md: "",
  sm: "h-7",
};

interface AutocompleteInputProps
  extends Omit<React.ComponentProps<typeof ArkCombobox.Input>, "size"> {
  /**
   * Whether the control is disabled.
   *
   * @default false
   */
  disabled?: boolean;
  /**
   * Whether to show the clear button.
   *
   * @default false
   */
  showClear?: boolean;
  /**
   * Whether to show the trigger button.
   *
   * @default false
   */
  showTrigger?: boolean;
  /**
   * The size of the input.
   *
   * @default "md"
   */
  size?: AutocompleteInputSize;
}

export const AutocompleteInput = (props: AutocompleteInputProps) => {
  const {
    size = "md",
    showTrigger = false,
    showClear = false,
    className,
    children,
    id,
    ...rest
  } = props;

  const { inputValue } = useArkComboboxContext();
  // In UI SDK's autocomplete the field's `id` is Ark's `ids.input`, which
  // Ark looks the field up by.
  const data = React.useContext(DataContext);
  React.useLayoutEffect(() => data?.setInputId(id), [data, id]);

  // The field fills the control: Ark UI positions and sizes the popup against
  // the control, so the two keep the same width.
  return (
    <AutocompleteControl data-size={size}>
      <InputGroup
        className={cn(
          inputGroupSizeClassName[size],
          "cn-combobox-input",
          className
        )}
        data-size={size}
      >
        {children}
        <ArkCombobox.Input asChild>
          <InputGroupInput
            data-slot="autocomplete-input"
            id={data ? undefined : id}
            {...rest}
          />
        </ArkCombobox.Input>
        <InputGroupAddon align="inline-end">
          {showTrigger ? (
            <ArkCombobox.Trigger asChild data-slot="combobox-trigger">
              <InputGroupButton
                className="[&_svg:not([class*='size-'])]:size-4 group-has-data-[slot=combobox-clear]/input-group:hidden data-pressed:bg-transparent"
                size="icon-xs"
                variant="ghost"
              >
                <ChevronsUpDownIcon
                  aria-hidden="true"
                  className="text-muted-foreground size-4 pointer-events-none"
                />
              </InputGroupButton>
            </ArkCombobox.Trigger>
          ) : null}
          {showClear && inputValue ? (
            <ArkCombobox.ClearTrigger asChild data-slot="combobox-clear">
              <InputGroupButton
                aria-label="Clear"
                size="icon-xs"
                variant="ghost"
              >
                <XIcon aria-hidden="true" />
              </InputGroupButton>
            </ArkCombobox.ClearTrigger>
          ) : null}
        </InputGroupAddon>
      </InputGroup>
    </AutocompleteControl>
  );
};

export const AutocompleteTrigger = (
  props: React.ComponentProps<typeof ArkCombobox.Trigger>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkCombobox.Trigger
      className={cn("[&_svg:not([class*='size-'])]:size-4", className)}
      data-slot="autocomplete-trigger"
      {...rest}
    >
      {children}
      <ChevronsUpDownIcon
        aria-hidden="true"
        className="text-muted-foreground size-4 pointer-events-none"
      />
    </ArkCombobox.Trigger>
  );
};

export const AutocompleteClear = (
  props: React.ComponentProps<typeof ArkCombobox.ClearTrigger>
) => <ArkCombobox.ClearTrigger data-slot="autocomplete-clear" {...props} />;

export const AutocompleteContent = (
  props: React.ComponentProps<typeof ArkCombobox.Content> & {
    /** Where the popup lines up with the field, in UI SDK's autocomplete. */
    align?: "start" | "center" | "end";
  }
) => {
  const { align, className, children, ...rest } = props;
  const data = React.useContext(DataContext);
  React.useLayoutEffect(() => data?.setAlign(align), [align, data]);

  return (
    <Portal>
      <ArkCombobox.Positioner
        className="isolate z-50"
        data-slot="autocomplete-positioner"
      >
        <ArkCombobox.Content
          className={cn(
            "bg-popover text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 ring-foreground/10 *:data-[slot=input-group]:bg-input/30 *:data-[slot=input-group]:border-input/30 overflow-hidden rounded-lg shadow-md ring-1 duration-100 *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-8 *:data-[slot=input-group]:shadow-none data-[side=inline-start]:slide-in-from-end-2 data-[side=inline-end]:slide-in-from-start-2 cn-menu-target cn-menu-translucent group/combobox-content relative max-h-(--available-height) w-(--reference-width) min-w-(--reference-width) max-w-(--available-width) origin-(--transform-origin) data-[chips=true]:min-w-(--reference-width)",
            className
          )}
          data-slot="autocomplete-content"
          {...rest}
        >
          {children}
        </ArkCombobox.Content>
      </ArkCombobox.Positioner>
    </Portal>
  );
};

interface AutocompleteGroupProps
  extends React.ComponentProps<typeof ArkCombobox.ItemGroup> {
  /**
   * The heading of the group
   */
  heading?: string | React.ReactNode;
}

export const AutocompleteGroup = (props: AutocompleteGroupProps) => {
  const { heading, children, ...rest } = props;

  return (
    <ArkCombobox.ItemGroup data-slot="autocomplete-group" {...rest}>
      {!!heading && <AutocompleteGroupLabel>{heading}</AutocompleteGroupLabel>}

      {children}
    </ArkCombobox.ItemGroup>
  );
};

export const AutocompleteGroupLabel = (
  props: React.ComponentProps<typeof ArkCombobox.ItemGroupLabel>
) => {
  const { className, ...rest } = props;

  return (
    <ArkCombobox.ItemGroupLabel
      className={cn("text-muted-foreground px-2 py-1.5 text-xs", className)}
      data-slot="autocomplete-group-label"
      {...rest}
    />
  );
};

interface AutocompleteItemProps
  extends React.ComponentProps<typeof ArkCombobox.Item> {
  /**
   * Shows the selected item's check at the row's end, with room kept for it.
   *
   * @default true
   */
  showIndicator?: boolean;
}

const ArkAutocompleteItem = (props: AutocompleteItemProps) => {
  const { showIndicator = true, className, children, ...rest } = props;

  return (
    <ArkCombobox.Item
      className={cn(
        "data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground gap-2 rounded-md py-1 pe-8 ps-1.5 text-sm [&_svg:not([class*='size-'])]:size-4 relative flex w-full cursor-default select-none items-center outline-hidden data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        showIndicator ? "pe-8" : "pe-2",
        className
      )}
      data-slot="autocomplete-item"
      persistFocus
      {...rest}
    >
      {children}

      {showIndicator ? (
        <span className="pointer-events-none absolute end-2 flex size-4 items-center justify-center">
          <ArkCombobox.ItemIndicator data-slot="autocomplete-item-indicator">
            <CheckIcon
              aria-hidden="true"
              className="cn-combobox-item-indicator-icon pointer-events-none"
            />
          </ArkCombobox.ItemIndicator>
        </span>
      ) : null}
    </ArkCombobox.Item>
  );
};

export const AutocompleteEmpty = (
  props: React.ComponentProps<typeof ArkCombobox.Empty>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkCombobox.Empty
      className={cn("text-muted-foreground hidden w-full justify-center py-2 text-center text-sm data-empty:flex group-data-empty/combobox-content:flex", className)}
      data-slot="autocomplete-empty"
      {...rest}
    >
      {children || "No results found."}
    </ArkCombobox.Empty>
  );
};

const AutocompleteListBase = (
  props: React.ComponentProps<typeof ArkComboboxList>
) => {
  const { className, ...rest } = props;

  return (
    <ArkCombobox.List
      className={cn(
        "no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1 p-1 data-empty:p-0 overflow-y-auto overscroll-contain",
        className
      )}
      {...rest}
    />
  );
};

export const AutocompleteList = (
  props: Omit<React.ComponentProps<typeof ArkComboboxList>, "children"> & {
    /**
     * The suggestions; or, in UI SDK's autocomplete with `items`, a function
     * that draws one, called for each shown.
     */
    // biome-ignore lint/suspicious/noExplicitAny: an item is whatever `items` holds; the root's type isn't the list's.
    children?: React.ReactNode | ((item: any) => React.ReactNode);
  }
) => {
  const { children, ...rest } = props;
  const data = React.useContext(DataContext);
  const content =
    typeof children === "function"
      ? data?.shown.map((item, index) => (
          <React.Fragment key={keyOf(item, index)}>
            {children(item)}
          </React.Fragment>
        ))
      : children;

  return (
    <AutocompleteListBase data-slot="autocomplete-list" {...rest}>
      {content}
    </AutocompleteListBase>
  );
};

export const AutocompleteCollection = (
  props: React.ComponentProps<typeof ArkComboboxList>
) => <AutocompleteListBase data-slot="autocomplete-collection" {...props} />;

export const AutocompleteSeparator = (
  props: React.ComponentProps<typeof Separator>
) => <Separator data-slot="autocomplete-separator" {...props} />;

/*
 * UI SDK's autocomplete, on Ark's combobox: without a `collection`, the
 * suggestions are the `AutocompleteItem`s on the page, each a `value` and a
 * `label`, and Ark's collection follows them in the order they stand. `value`
 * is the text in the field, and `onValueChange(text, details)` gets it, with
 * the suggestion chosen in `details.item`. Give `items` and the list's
 * render function draws each one shown, filtered by the text unless
 * `filter={false}`.
 */

/** A suggestion: a string, or its `value` and `label`. */
type AutocompleteEntry =
  | string
  | { disabled?: boolean; label: string; value: string };

interface Suggestion {
  disabled?: boolean;
  element: HTMLElement | null;
  label: string;
  value: string;
}

const DataContext = React.createContext<{
  register: (suggestion: Suggestion) => () => void;
  setAlign: (align: "start" | "center" | "end" | undefined) => void;
  setInputId: (id: string | undefined) => void;
  shown: readonly unknown[];
} | null>(null);

const labelOf = (item: unknown) => {
  if (typeof item === "string") {
    return item;
  }
  const own = item as { label?: unknown; value?: unknown };
  return String(own.label ?? own.value ?? "");
};

const keyOf = (item: unknown, index: number): React.Key => {
  if (typeof item === "string") {
    return item;
  }
  const own = (item ?? {}) as { value?: unknown; id?: unknown };
  const key = own.value ?? own.id;
  return typeof key === "string" || typeof key === "number" ? key : index;
};

/** Page order, for suggestions in a popup the list portals. */
const byPlace = (a: Suggestion, b: Suggestion) => {
  if (!(a.element && b.element)) {
    return 0;
  }
  // biome-ignore lint/suspicious/noBitwiseOperators: compareDocumentPosition answers with a bit mask
  return a.element.compareDocumentPosition(b.element) &
    Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1;
};

/** Where the popup goes for the content's `align`. */
const PLACEMENTS = {
  center: "bottom",
  end: "bottom-end",
  start: "bottom-start",
} as const;

type AutocompleteDataProps = Omit<
  React.ComponentProps<typeof ArkCombobox.Root>,
  | "collection"
  | "defaultInputValue"
  | "defaultValue"
  | "inputValue"
  | "onHighlightChange"
  | "onInputValueChange"
  | "onValueChange"
  | "value"
> & {
  /** Whether the first suggestion is highlighted as the text changes. */
  autoHighlight?: boolean;
  defaultValue?: string;
  /** Whether `items` are filtered by the text, or a function that keeps one. */
  filter?: boolean | ((item: string, query: string) => boolean) | null;
  /** The suggestions as data, for the list's render function. */
  items?: readonly AutocompleteEntry[];
  /** Called as the highlight moves, with the suggestion's value. */
  onHighlight?: (value: string | null) => void;
  /** Called as the text changes, typed or chosen; a chosen suggestion is `details.item`. */
  onValueChange?: (
    value: string,
    details: {
      cancel: () => void;
      item?: { label: string; value: string };
      reason: string;
    }
  ) => void;
  /** Whether the suggestions show when the field gets focus. */
  openOnFocus?: boolean;
  /** The text in the field. */
  value?: string;
};

const AutocompleteFromItems = (props: AutocompleteDataProps) => {
  const {
    autoHighlight,
    children,
    defaultValue,
    filter,
    items,
    onHighlight,
    onValueChange,
    openOnFocus,
    value,
    ...rest
  } = props;
  const suggestions = React.useRef(new Map<string, Suggestion>());
  const [version, bump] = React.useReducer((n: number) => n + 1, 0);
  const [inputId, setInputId] = React.useState<string>();
  const [align, setAlign] = React.useState<"start" | "center" | "end">();
  const [typed, setTyped] = React.useState(defaultValue ?? "");
  const text = value ?? typed;
  const register = React.useCallback((suggestion: Suggestion) => {
    suggestions.current.set(suggestion.value, suggestion);
    bump();
    return () => {
      suggestions.current.delete(suggestion.value);
      bump();
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` says the suggestions changed.
  const collection = React.useMemo(
    () =>
      createListCollection<Suggestion>({
        isItemDisabled: (item) => Boolean(item.disabled),
        items: [...suggestions.current.values()].sort(byPlace),
        itemToString: (item) => item.label,
        itemToValue: (item) => item.value,
      }),
    [version]
  );
  const shown = React.useMemo(() => {
    if (!items || filter === false || filter === null) {
      return items ?? [];
    }
    const query = text.trim().toLowerCase();
    return items.filter((item) =>
      typeof filter === "function"
        ? filter(labelOf(item), text)
        : labelOf(item).toLowerCase().includes(query)
    );
  }, [filter, items, text]);
  const context = React.useMemo(
    () => ({ register, setAlign, setInputId, shown }),
    [register, shown]
  );

  return (
    <DataContext.Provider value={context}>
      <ArkAutocompleteRoot
        collection={collection}
        ids={inputId ? { input: inputId } : undefined}
        inputBehavior={autoHighlight ? "autohighlight" : "autocomplete"}
        inputValue={text}
        onHighlightChange={(details) => onHighlight?.(details.highlightedValue)}
        onInputValueChange={(details) => {
          const chosen =
            details.reason === "item-select"
              ? [...suggestions.current.values()].find(
                  (each) => each.label === details.inputValue
                )
              : undefined;
          let canceled = false;
          onValueChange?.(details.inputValue, {
            cancel: () => {
              canceled = true;
            },
            item: chosen
              ? { label: chosen.label, value: chosen.value }
              : undefined,
            reason: details.reason ?? "input-change",
          });
          if (!canceled && value === undefined) {
            setTyped(details.inputValue);
          }
        }}
        openOnClick={openOnFocus ?? true}
        positioning={align ? { placement: PLACEMENTS[align] } : undefined}
        {...rest}
      >
        {children}
      </ArkAutocompleteRoot>
    </DataContext.Provider>
  );
};

/**
 * The autocomplete. Without a `collection` it's UI SDK's: the suggestions
 * are the items on the page, and `value` is the field's text. With one,
 * it's Ark's combobox root.
 */
export const Autocomplete = ((props: {
  /** The suggestions as Ark's list collection. Given one, it's Ark's combobox root. */
  collection?: unknown;
}) =>
  props.collection ? (
    <ArkAutocompleteRoot
      {...(props as React.ComponentProps<typeof ArkAutocompleteRoot>)}
    />
  ) : (
    <AutocompleteFromItems {...(props as AutocompleteDataProps)} />
  )) as ArkCombobox.RootComponent &
  ((props: AutocompleteDataProps) => React.JSX.Element);

type AutocompleteDataItemProps = Omit<AutocompleteItemProps, "item"> & {
  disabled?: boolean;
  /** What the field takes when it's chosen; its text by default. */
  label?: string;
  value: string;
};

/** UI SDK's suggestion: found by its `value`. */
const AutocompleteDataItem = (props: AutocompleteDataItemProps) => {
  const { children, disabled, label, value, ...rest } = props;
  const data = React.useContext(DataContext);
  const own = label ?? (typeof children === "string" ? children : value);
  const [element, setElement] = React.useState<HTMLDivElement | null>(null);
  React.useLayoutEffect(
    () => data?.register({ disabled, element, label: own, value }),
    [data, disabled, element, own, value]
  );

  return (
    <ArkAutocompleteItem
      item={{ disabled, label: own, value }}
      ref={setElement}
      {...rest}
    >
      {children}
    </ArkAutocompleteItem>
  );
};

/**
 * A suggestion. Given a `value` it's UI SDK's; given an `item`, Ark's.
 */
export const AutocompleteItem = (
  props: AutocompleteItemProps | AutocompleteDataItemProps
) =>
  "item" in props && props.item !== undefined ? (
    <ArkAutocompleteItem {...props} />
  ) : (
    <AutocompleteDataItem {...(props as AutocompleteDataItemProps)} />
  );
