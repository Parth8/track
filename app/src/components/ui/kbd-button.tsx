import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";

export interface KbdButtonProps extends Omit<ButtonProps, "children"> {
  /** The label, before the shortcut. */
  children?: ReactNode;
  /**
   * The shortcut's keys, one cap each, as they should read: `["⌘", "K"]`,
   * `["Ctrl", "S"]`, `["/"]`. It's shown only: bind the keys yourself.
   */
  shortcut?: string[];
  /**
   * When the shortcut shows: always, or only while the button is hovered
   * or has keyboard focus, sliding in. It keeps its space either way.
   *
   * @default "always"
   */
  showShortcutOn?: "always" | "hover";
}

/** `aria-keyshortcuts` names for the usual modifier glyphs. */
const KEY_NAMES: Record<string, string> = {
  Cmd: "Meta",
  Ctrl: "Control",
  Option: "Alt",
  "⇧": "Shift",
  "⌃": "Control",
  "⌘": "Meta",
  "⌥": "Alt",
};

/** The shortcut as `aria-keyshortcuts` spells it: `Meta+K`. */
const ariaKeys = (keys: string[]) =>
  keys.length > 0
    ? keys.map((key) => KEY_NAMES[key] ?? key).join("+")
    : undefined;

/** Hidden keys slide in from the label's side on hover and keyboard focus. */
const ON_HOVER =
  "translate-x-(--kbd-button-shift) opacity-0 transition-[opacity,translate] duration-200 ease-out [--kbd-button-shift:-0.25rem] group-hover/button:translate-x-0 group-hover/button:opacity-100 group-focus-visible/button:translate-x-0 group-focus-visible/button:opacity-100 motion-reduce:translate-x-0 rtl:[--kbd-button-shift:0.25rem]";

/**
 * A Button that shows its keyboard shortcut in key caps after the label,
 * and says it to screen readers with `aria-keyshortcuts`. It only shows
 * the shortcut; binding the keys is your app's. With `showShortcutOn`
 * set to `"hover"`, the caps slide and fade in on hover and keyboard focus
 * with a CSS transition (only fade with reduced motion).
 */
export const KbdButton = (props: KbdButtonProps) => {
  const { shortcut = [], showShortcutOn = "always", children, ...rest } = props;
  return (
    <Button aria-keyshortcuts={ariaKeys(shortcut)} {...rest}>
      {children}
      {shortcut.length > 0 ? (
        <span
          className={cn("ms-auto ps-1", showShortcutOn === "hover" && ON_HOVER)}
          data-slot="kbd-button-shortcut"
        >
          <KbdGroup>
            {shortcut.map((key) => (
              <Kbd className="bg-current/15 text-current" key={key}>
                {key}
              </Kbd>
            ))}
          </KbdGroup>
        </span>
      ) : null}
    </Button>
  );
};
