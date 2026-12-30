"use client";

import { type ReactNode, useEffect, useState } from "react";

interface ClientOnlyProps {
  /**
   * What renders once it's mounted in the browser: nodes, or a function that
   * returns them, so browser-only code runs only then.
   */
  children: ReactNode | (() => ReactNode);
  /** What renders on the server and until it mounts. */
  fallback?: ReactNode;
}

export const ClientOnly = (props: ClientOnlyProps) => {
  const { children, fallback = null } = props;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
  }, []);

  if (!ready) {
    return fallback;
  }

  if (typeof children === "function") {
    return children();
  }

  return children;
};
