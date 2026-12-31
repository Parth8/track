import { toast as sonner } from "sonner";

/** A short word above the tabs, with one thing you can do about it. It stays as long as it takes to read, and an action long enough to reach. */
export const toast = (message: string, action?: { label: string; run: () => void } | null) =>
  sonner(message, action ? { action: { label: action.label, onClick: action.run }, duration: 15000 } : { duration: Math.max(4000, message.length * 75) });
