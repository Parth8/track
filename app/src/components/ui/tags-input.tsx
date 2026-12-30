"use client";

import {
  TagsInput as ArkTagsInput,
  useTagsInput as useArkTagsInput,
  useTagsInputContext as useArkTagsInputContext,
} from "@ark-ui/react/tags-input";
import { XIcon } from "lucide-react";
import type React from "react";
import { createContext, useContext, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  InputGroup,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

type TagsInputSize = "sm" | "md" | "lg";

// The control's height for each size, on this base's InputGroup.
const inputGroupSizeClassName: Record<TagsInputSize, string> = {
  lg: "h-9",
  md: "",
  sm: "h-7",
};

interface TagsInputSizeProps {
  /**
   * The size of the control.
   *
   * @default "md"
   */
  size?: TagsInputSize;
}

export const useTagsInput = useArkTagsInput;
export const useTagsInputContext = useArkTagsInputContext;
export const TagsInputContext = ArkTagsInput.Context;

/** What the field holds, in order: a tag (a token), or the text typed after the tags. */
export type TagsInputSegment = string | TagsInputToken;

/** Drives a tags input from anywhere: pass it as the input's `controller`. */
export interface TagsInputController {
  /** Focuses the input, with the caret at its start or end. */
  focus: (options?: { at?: "start" | "end" }) => void;
  /** The tags, as tokens, then the text typed after them, if any. */
  getValue: () => TagsInputSegment[];
  /** Sets the tags (the tokens) and the text typed (the strings). Returns whether it's linked. */
  setValue: (segments: readonly TagsInputSegment[]) => boolean;
}

type ArkTagsInputApi = ReturnType<typeof useArkTagsInputContext>;

/** The input each controller focuses, set by the tags input it's passed to. */
const controlledInputs = new WeakMap<TagsInputController, HTMLInputElement>();

/** The state each controller reads and sets. */
const controlledStates = new WeakMap<
  TagsInputController,
  React.RefObject<ArkTagsInputApi | null>
>();

/** Makes a controller: `useState(createTagsInputController)`. */
export const createTagsInputController = (): TagsInputController => {
  const api = () => controlledStates.get(controller)?.current ?? null;
  const controller: TagsInputController = {
    focus: (options) => {
      const input = controlledInputs.get(controller);
      if (!input) {
        return;
      }
      input.focus();
      if (options?.at) {
        const at = options.at === "end" ? input.value.length : 0;
        input.setSelectionRange(at, at);
      }
    },
    getValue: () => {
      const now = api();
      if (!now) {
        return [];
      }
      const tokens = now.value.map((tag) => ({ label: tag, value: tag }));
      return now.inputValue ? [...tokens, now.inputValue] : tokens;
    },
    setValue: (segments) => {
      const now = api();
      if (!now) {
        return false;
      }
      const tags: string[] = [];
      let text = "";
      for (const segment of segments) {
        if (typeof segment === "string") {
          text += segment;
        } else {
          tags.push(segment.value);
        }
      }
      now.setValue(tags);
      now.setInputValue(text);
      return true;
    },
  };
  return controller;
};

/** Why a typed tag was turned away. */
export type TagsInputRejectReason =
  | "duplicate"
  | "invalid"
  | "too-long"
  | "too-many";

/** A tag the input draws itself, for `renderToken`. */
export interface TagsInputToken {
  label: string;
  value: string;
}

/** The tag a `TagsInputItem` drawn by the input stands for. */
const TokenContext = createContext<{ index: number; value: string } | null>(
  null
);

interface TagsInputProps
  extends React.ComponentProps<typeof ArkTagsInput.Root>,
    TagsInputSizeProps {
  /** Focuses the input from anywhere: see `createTagsInputController`. */
  controller?: TagsInputController;
  /** Props for the input the tags are typed in: its `placeholder`, `aria-label`… */
  inputProps?: React.ComponentProps<typeof TagsInputInput>;
  /**
   * Called when typed or pasted text is turned away as a tag, with the
   * text and why: Ark's `onValueInvalid` with the tag it refused.
   */
  onReject?: (tag: string, details: { reason: TagsInputRejectReason }) => void;
  /**
   * Draws each tag when the input draws them (it has no children): a
   * `TagsInputItem` of the tag by default.
   */
  renderToken?: (token: TagsInputToken) => React.ReactNode;
  /**
   * Whether to show the clear button.
   *
   * @default true
   */
  showClear?: boolean;
}

/** Keeps the latest state at hand, for `onReject` and the controller to read. */
const StateBridge = (props: {
  controller?: TagsInputController;
  state: React.RefObject<ArkTagsInputApi | null>;
}) => {
  const api = useArkTagsInputContext();
  useEffect(() => {
    props.state.current = api;
    if (props.controller) {
      controlledStates.set(props.controller, props.state);
    }
  });
  return null;
};

export const TagsInput = (props: TagsInputProps) => {
  const {
    size = "md",
    showClear,
    editable = false,
    tabIndex,
    className,
    children,
    controller,
    inputProps,
    onReject,
    onValueInvalid,
    renderToken,
    ...rest
  } = props;
  const state = useRef<ArkTagsInputApi | null>(null);
  const input = (element: HTMLInputElement | null) => {
    if (controller && element) {
      controlledInputs.set(controller, element);
    }
  };

  return (
    <ArkTagsInput.Root
      className={cn(
        "group/tags-input",
        "flex w-full flex-col gap-2",
        className
      )}
      data-size={size}
      data-slot="tags-input"
      editable={editable}
      onValueInvalid={(details) => {
        onValueInvalid?.(details);
        if (!onReject) {
          return;
        }
        const tag = state.current?.inputValue.trim() ?? "";
        const taken = state.current?.value.includes(tag) ?? false;
        let reason: TagsInputRejectReason = taken ? "duplicate" : "invalid";
        if (details.reason === "rangeOverflow") {
          reason = "too-many";
        }
        onReject(tag, { reason });
      }}
      {...rest}
    >
      {onReject || controller ? (
        <StateBridge controller={controller} state={state} />
      ) : null}
      <TagsInputControl showClear={showClear} size={size}>
        {children === undefined ? (
          <TagsInputContext>
            {({ value }) =>
              value.map((tag, index) => (
                <TokenContext.Provider key={tag} value={{ index, value: tag }}>
                  {renderToken ? (
                    renderToken({ label: tag, value: tag })
                  ) : (
                    <TagsInputItem>{tag}</TagsInputItem>
                  )}
                </TokenContext.Provider>
              ))
            }
          </TagsInputContext>
        ) : (
          children
        )}

        <TagsInputInput
          {...inputProps}
          ref={controller ? input : inputProps?.ref}
        />
      </TagsInputControl>

      <ArkTagsInput.HiddenInput tabIndex={tabIndex} />
    </ArkTagsInput.Root>
  );
};

interface TagsInputControlProps
  extends React.ComponentProps<typeof ArkTagsInput.Control>,
    TagsInputSizeProps {
  /**
   * Whether to show the clear button.
   *
   * @default true
   */
  showClear?: boolean;
}

export const TagsInputControl = (props: TagsInputControlProps) => {
  const { size = "md", showClear = true, className, children, ...rest } = props;

  const api = useTagsInputContext();

  return (
    <ArkTagsInput.Control asChild data-slot="tags-input-control" {...rest}>
      <InputGroup
        className={cn(
          inputGroupSizeClassName[size],
          "h-auto in-data-[size=lg]:min-h-9 in-data-[size=sm]:min-h-7 min-h-8",
          "p-1",
          "flex-wrap content-start items-center gap-1",
          "data-disabled:pointer-events-none data-disabled:opacity-64",
          className
        )}
        data-size={size}
      >
        {children}
        {showClear && api.value.length > 0 && (
          <TagsInputClearTrigger aria-label="Clear all tags" />
        )}
      </InputGroup>
    </ArkTagsInput.Control>
  );
};

interface TagsInputItemProps
  extends Omit<
    React.ComponentProps<typeof ArkTagsInput.Item>,
    "index" | "value"
  > {
  /** The tag's place; left out inside a tags input that draws its own tags. */
  index?: number | string;
  /**
   * Whether to show the clear trigger.
   *
   * @default true
   */
  showDelete?: boolean;
  /** The tag; left out inside a tags input that draws its own tags. */
  value?: string;
}

export const TagsInputItem = (props: TagsInputItemProps) => {
  const token = useContext(TokenContext);
  const {
    showDelete = true,
    className,
    children,
    index = token?.index ?? 0,
    value = token?.value ?? "",
    ...rest
  } = props;

  return (
    <ArkTagsInput.Item
      className={cn(
        "h-6 in-data-[size=lg]:h-7 in-data-[size=sm]:h-5 max-w-full",
        "pr-0.5 in-data-[size=lg]:pl-2 in-data-[size=sm]:pl-1 pl-1.5",
        "inline-flex shrink-0 items-center gap-1",
        "bg-secondary",
        "in-data-[size=lg]:text-sm text-secondary-foreground text-xs",
        "rounded-md border outline-none",
        "data-highlighted:border-primary/30 data-highlighted:bg-primary/10",
        className
      )}
      data-slot="tags-input-item"
      index={index}
      value={value}
      {...rest}
    >
      <TagsInputItemPreview>
        <TagsInputItemText>{children}</TagsInputItemText>
        {showDelete ? <TagsInputItemDeleteTrigger /> : null}
      </TagsInputItemPreview>
      <TagsInputItemInput />
    </ArkTagsInput.Item>
  );
};

export const TagsInputItemPreview = (
  props: React.ComponentProps<typeof ArkTagsInput.ItemPreview>
) => {
  const { className, ...rest } = props;

  return (
    <ArkTagsInput.ItemPreview
      className={cn("inline-flex max-w-full items-center gap-1", className)}
      data-slot="tags-input-item-preview"
      {...rest}
    />
  );
};

export const TagsInputItemText = (
  props: React.ComponentProps<typeof ArkTagsInput.ItemText>
) => {
  const { className, ...rest } = props;

  return (
    <ArkTagsInput.ItemText
      className={cn("truncate", className)}
      data-slot="tags-input-item-text"
      {...rest}
    />
  );
};

export const TagsInputItemDeleteTrigger = (
  props: React.ComponentProps<typeof ArkTagsInput.ItemDeleteTrigger>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkTagsInput.ItemDeleteTrigger
      asChild
      data-slot="tags-input-item-delete-trigger"
      {...rest}
    >
      <InputGroupButton
        className={cn(
          "in-data-[size=lg]:size-6 in-data-[size=sm]:size-4 size-5",
          "shrink-0",
          "text-muted-foreground",
          "rounded-[calc(var(--radius)-5px)]",
          "[&_svg:not([class*='size-'])]:size-3",
          "hover:text-foreground",
          className
        )}
        size="icon-xs"
        variant="ghost"
      >
        {children ?? <XIcon aria-hidden />}
      </InputGroupButton>
    </ArkTagsInput.ItemDeleteTrigger>
  );
};

export const TagsInputItemInput = (
  props: React.ComponentProps<typeof ArkTagsInput.ItemInput>
) => (
  <ArkTagsInput.ItemInput asChild data-slot="tags-input-item-input" {...props}>
    <InputGroupInput
      className={cn(
        "px-1 text-xs",
        "h-6 in-data-[size=lg]:h-7 in-data-[size=sm]:h-5"
      )}
    />
  </ArkTagsInput.ItemInput>
);

export const TagsInputInput = (
  props: React.ComponentProps<typeof ArkTagsInput.Input>
) => (
  <ArkTagsInput.Input asChild data-slot="tags-input-input" {...props}>
    <InputGroupInput
      className={cn(
        "w-auto min-w-18 max-w-full flex-auto shrink basis-auto",
        "h-7 in-data-[size=lg]:h-8 in-data-[size=sm]:h-6"
      )}
    />
  </ArkTagsInput.Input>
);

export const TagsInputClearTrigger = (
  props: React.ComponentProps<typeof ArkTagsInput.ClearTrigger>
) => {
  const { className, children, ...rest } = props;

  return (
    <ArkTagsInput.ClearTrigger
      asChild
      data-slot="tags-input-clear-trigger"
      {...rest}
    >
      <InputGroupButton
        className={cn(
          "ms-auto shrink-0 self-center text-muted-foreground hover:text-foreground",
          className
        )}
        size="icon-xs"
        variant="ghost"
      >
        {children ?? <XIcon aria-hidden />}
      </InputGroupButton>
    </ArkTagsInput.ClearTrigger>
  );
};

interface TagsInputRootProviderProps
  extends React.ComponentProps<typeof ArkTagsInput.RootProvider>,
    TagsInputSizeProps {
  /**
   * Whether to show the clear button.
   *
   * @default true
   */
  showClear?: boolean;
}

export const TagsInputRootProvider = (props: TagsInputRootProviderProps) => {
  const { size = "md", showClear, className, children, ...rest } = props;

  return (
    <ArkTagsInput.RootProvider
      className={cn(
        "group/tags-input",
        "flex w-full flex-col gap-2",
        className
      )}
      data-size={size}
      data-slot="tags-input-root-provider"
      {...rest}
    >
      <TagsInputControl showClear={showClear} size={size}>
        {children}
      </TagsInputControl>
      <ArkTagsInput.HiddenInput />
    </ArkTagsInput.RootProvider>
  );
};
