import { toast as sonner } from "sonner";

/** A short word above the tabs, with one thing you can do about it. */
export const toast = (message: string, action?: { label: string; run: () => void } | null) =>
  sonner(message, action ? { action: { label: action.label, onClick: action.run }, duration: 7000 } : undefined);
