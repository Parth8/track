"use client";

import {
  Editable as ArkEditable,
  useEditableContext,
} from "@ark-ui/react/editable";
import type React from "react";
import { cn } from "@/lib/utils";

export const useEditable = useEditableContext;
export const EditableContext = ArkEditable.Context;

export interface EditableProps
  extends React.ComponentProps<typeof ArkEditable.Root> {
  /**
   * The orientation of the editable
   */
  orientation?: "horizontal" | "vertical";
}

export const Editable = (props: EditableProps) => {
  const { orientation = "horizontal", className, ...rest } = props;

  return (
    <ArkEditable.Root
      className={cn(
        "group/editable flex w-full min-w-0 items-center gap-1",
        "data-[orientation=vertical]:flex-col data-[orientation=vertical]:items-stretch",
        className
      )}
      data-orientation={orientation}
      data-slot="editable"
      {...rest}
    />
  );
};

export const EditableArea = (
  props: React.ComponentProps<typeof ArkEditable.Area>
) => {
  const { className, ...rest } = props;

  return (
    <ArkEditable.Area
      className={cn(
        "relative min-w-0 flex-1 overflow-visible",
        "h-8 has-[[data-size=lg]]:h-9 has-[[data-size=sm]]:h-7",
        "group-data-[orientation=vertical]/editable:h-auto group-data-[orientation=vertical]/editable:min-h-16",
        className
      )}
      data-slot="editable-area"
      {...rest}
    />
  );
};

export const EditableInput = (
  props: React.ComponentProps<typeof ArkEditable.Input>
) => {
  const {
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    className,
    ...rest
  } = props;
  const editable = useEditableContext();
  // zag names the input "editable input", which wins over a visible label.
  // Point it at the label instead: inside a `Field` the reference finds the
  // `FieldLabel`, and with no label rendered it finds nothing and zag's name
  // stays. A name passed in takes over. Only the keys in use are passed,
  // since an `undefined` one would clear zag's name on Vue.
  const name =
    ariaLabel === undefined && ariaLabelledBy === undefined
      ? { "aria-labelledby": editable.getLabelProps().id }
      : { "aria-label": ariaLabel, "aria-labelledby": ariaLabelledBy };

  return (
    <ArkEditable.Input
      className={cn(
        "absolute inset-0 size-full min-h-0 min-w-0 outline-none",
        "[&[hidden]]:hidden!",
        className
      )}
      data-slot="editable-input"
      {...name}
      {...rest}
      autoCapitalize="off"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
    />
  );
};

export const EditablePreview = (
  props: React.ComponentProps<typeof ArkEditable.Preview> & {
    size?: "sm" | "md" | "lg";
  }
) => {
  const { className, size = "md", ...rest } = props;

  return (
    <ArkEditable.Preview
      className={cn(
        "absolute inset-0 flex size-full min-h-0 cursor-text items-center overflow-hidden",
        "rounded-lg border border-transparent bg-transparent px-3 text-sm",
        "hover:border-input hover:bg-input/30",
        "data-placeholder-shown:text-muted-foreground",
        "group-data-[orientation=vertical]/editable:items-start group-data-[orientation=vertical]/editable:py-2",
        "[&[hidden]]:hidden!",
        className
      )}
      data-size={size}
      data-slot="editable-preview"
      {...rest}
    />
  );
};

export const EditableControl = (
  props: React.ComponentProps<typeof ArkEditable.Control>
) => {
  const { className, ...rest } = props;

  return (
    <ArkEditable.Control
      className={cn(
        "flex shrink-0 items-center gap-0.5",
        "group-data-[orientation=vertical]/editable:self-end",
        className
      )}
      data-slot="editable-control"
      {...rest}
    />
  );
};

export const EditableEditTrigger = (
  props: React.ComponentProps<typeof ArkEditable.EditTrigger>
) => <ArkEditable.EditTrigger data-slot="editable-edit-trigger" {...props} />;

export const EditableCancelTrigger = (
  props: React.ComponentProps<typeof ArkEditable.CancelTrigger>
) => (
  <ArkEditable.CancelTrigger data-slot="editable-cancel-trigger" {...props} />
);

export const EditableSubmitTrigger = (
  props: React.ComponentProps<typeof ArkEditable.SubmitTrigger>
) => (
  <ArkEditable.SubmitTrigger data-slot="editable-submit-trigger" {...props} />
);
