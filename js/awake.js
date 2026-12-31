// The screen stays on while something needs it: a boarding pass at the gate, following where you are.
// The browser lets go whenever the app is away, so it's asked for again on coming back.

/** Keeps the screen on; returns what lets it go. */
export function stayAwake() {
  if (!globalThis.navigator?.wakeLock || !globalThis.document) return () => {};
  let lock = null;
  let on = true;
  const hold = async () => {
    if (!on || document.hidden) return;
    lock = await navigator.wakeLock.request("screen").catch(() => null);
    if (!on) lock?.release().catch(() => {});
  };
  hold();
  document.addEventListener("visibilitychange", hold);
  return () => {
    on = false;
    document.removeEventListener("visibilitychange", hold);
    lock?.release().catch(() => {});
  };
}
