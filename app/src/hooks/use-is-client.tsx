"use client";

import React from "react";

// Nothing to subscribe to: once the browser is rendering, the answer
// never changes.
const subscribe = () => () => undefined;
const getSnapshot = () => true;
// The server's answer, which React also uses while hydrating, so the
// markup matches the server's.
const getServerSnapshot = () => false;

/**
 * Whether the component is rendering in the browser: `false` on the server
 * and while hydrating (so the markup matches), `true` everywhere else,
 * from the first render of a component that mounts later.
 * @returns `false` on the server and while hydrating, `true` after.
 */
export function useIsClient(): boolean {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
