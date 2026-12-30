"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useState,
} from "react";
import { cn } from "@/lib/utils";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

interface PasswordStore {
  autoComplete?: string;
  defaultValue?: string;
  disabled: boolean;
  /** The field's own props given on the root, as UI SDK's are. */
  field: FieldProps;
  invalid: boolean;
  setVisible: (next: boolean) => void;
  visible: boolean;
}

/** The field's props UI SDK's password input takes on its root. */
interface FieldProps {
  form?: string;
  name?: string;
  /** Called with the password as it's typed. */
  onValueChange?: (value: string) => void;
  readOnly?: boolean;
  required?: boolean;
  /** The password, to control it. */
  value?: string;
}

const PasswordContext = createContext<PasswordStore | null>(null);

export const usePasswordInput = () => {
  const store = useContext(PasswordContext);
  if (!store) {
    throw new Error("Password input parts must be inside PasswordInput.");
  }
  return store;
};

interface PasswordInputProps
  extends Omit<ComponentProps<"div">, "defaultValue">,
    FieldProps {
  autoComplete?: string;
  defaultValue?: string;
  defaultVisible?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  onVisibilityChange?: (details: { visible: boolean }) => void;
  /** Called when the password shows or hides, as UI SDK's is. */
  onVisibleChange?: (visible: boolean) => void;
  size?: "sm" | "md" | "lg";
  visible?: boolean;
}

export const PasswordInput = (props: PasswordInputProps) => {
  const {
    autoComplete,
    children,
    className,
    defaultValue,
    defaultVisible = false,
    disabled = false,
    invalid = false,
    onVisibilityChange,
    onVisibleChange,
    size = "md",
    visible,
    form,
    name,
    onValueChange,
    readOnly,
    required,
    value,
    ...rest
  } = props;
  const [uncontrolled, setUncontrolled] = useState(defaultVisible);
  const shown = visible ?? uncontrolled;
  const setVisible = (next: boolean) => {
    if (visible === undefined) {
      setUncontrolled(next);
    }
    onVisibilityChange?.({ visible: next });
    onVisibleChange?.(next);
  };

  return (
    <PasswordContext.Provider
      value={{
        autoComplete,
        defaultValue,
        disabled,
        field: { form, name, onValueChange, readOnly, required, value },
        invalid,
        setVisible,
        visible: shown,
      }}
    >
      <div
        className={cn(
          "group/password-input",
          "w-full",
          "flex flex-col items-start gap-2",
          className
        )}
        data-disabled={disabled || undefined}
        data-invalid={invalid || undefined}
        data-size={size}
        data-slot="password-input"
        {...rest}
      >
        {children}
      </div>
    </PasswordContext.Provider>
  );
};

export const PasswordInputGroup = (
  props: ComponentProps<typeof InputGroup>
) => {
  const { className, ...rest } = props;
  const store = usePasswordInput();

  return (
    <InputGroup
      className={cn(
        "in-data-[size=lg]:h-9 in-data-[size=sm]:h-7",
        "data-disabled:pointer-events-none data-disabled:opacity-64",
        className
      )}
      data-disabled={store.disabled || undefined}
      data-invalid={store.invalid || undefined}
      data-slot="password-input-control"
      {...rest}
    />
  );
};

export const PasswordInputInput = (
  props: ComponentProps<typeof InputGroupInput>
) => {
  const { defaultValue, type: _type, onChange, ...own } = props;
  const store = usePasswordInput();
  const { onValueChange, ...field } = store.field;
  // The root's field props, then the field's own.
  const rest = {
    ...Object.fromEntries(
      Object.entries(field).filter(([, value]) => value !== undefined)
    ),
    ...own,
  };

  return (
    <InputGroupInput
      // A shown password is still a secret: no spell check, which can send
      // it to a spelling service, and no capitalizing or correcting on a
      // phone keyboard, which would change it.
      autoCapitalize="off"
      autoCorrect="off"
      onChange={(event) => {
        onChange?.(event);
        onValueChange?.(event.currentTarget.value);
      }}
      spellCheck={false}
      {...rest}
      aria-invalid={store.invalid || undefined}
      autoComplete={rest.autoComplete ?? store.autoComplete}
      data-slot="password-input-input"
      defaultValue={
        rest.value === undefined
          ? (defaultValue ?? store.defaultValue)
          : undefined
      }
      disabled={rest.disabled ?? store.disabled}
      type={store.visible ? "text" : "password"}
    />
  );
};

export const PasswordInputTrigger = (
  props: ComponentProps<typeof InputGroupButton>
) => {
  const { children, onClick, onPointerDown, ...rest } = props;
  const store = usePasswordInput();
  const handleClick: NonNullable<
    ComponentProps<typeof InputGroupButton>["onClick"]
  > = (event) => {
    onClick?.(event);
    if (event.defaultPrevented || store.disabled) {
      return;
    }
    store.setVisible(!store.visible);
  };
  // A mouse press leaves focus in the input, so typing carries on.
  const handlePointerDown: NonNullable<
    ComponentProps<typeof InputGroupButton>["onPointerDown"]
  > = (event) => {
    onPointerDown?.(event);
    if (!event.defaultPrevented && event.pointerType === "mouse") {
      event.preventDefault();
    }
  };

  return (
    <InputGroupAddon align="inline-end">
      <InputGroupButton
        aria-label={store.visible ? "Hide password" : "Show password"}
        disabled={store.disabled}
        size="icon-xs"
        variant="ghost"
        {...rest}
        data-slot="password-input-visibility-trigger"
        onClick={handleClick}
        onPointerDown={handlePointerDown}
      >
        {children ?? <PasswordInputIndicator />}
      </InputGroupButton>
    </InputGroupAddon>
  );
};

export const PasswordInputIndicator = (props: {
  children?: ReactNode;
  className?: string;
  fallback?: ReactNode;
}) => {
  const { children, className, fallback } = props;
  const store = usePasswordInput();

  return (
    <span
      className={cn("contents", className)}
      data-slot="password-input-indicator"
    >
      {store.visible
        ? (children ?? <EyeIcon aria-hidden />)
        : (fallback ?? <EyeOffIcon aria-hidden />)}
    </span>
  );
};
