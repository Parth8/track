"use client";

import React from "react";

type UseScriptStatus = "idle" | "loading" | "ready" | "error";

interface UseScriptOptions {
  /** An `id` for the `<script>` element it adds. */
  id?: string;
  /**
   * Removes the `<script>` element the hook added (and forgets its status)
   * once no mounted component uses its URL any more. It stays by default,
   * so the next mount is instant.
   * @default false
   */
  removeOnUnmount?: boolean;
  /**
   * Holds off loading (the status stays `idle`): to wait for consent, say.
   * @default false
   */
  shouldPreventLoad?: boolean;
}

/** A script on the page: its tag, how far it has got, and who's using it. */
interface Script {
  node: HTMLScriptElement;
  /** Whether this hook added the tag: only then may it take it out. */
  owned: boolean;
  status: Exclude<UseScriptStatus, "idle">;
  /** Mounted components using it. */
  users: number;
}

/** Every script the hook knows, by its full URL, shared by every component. */
const scripts = new Map<string, Script>();
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) {
    listener();
  }
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/** The full URL a `src` points at: two spellings of one address share a tag. */
function urlOf(src: string) {
  try {
    return new URL(src, document.baseURI).href;
  } catch {
    return src;
  }
}

/** A tag already in the page for the URL, compared by its resolved `src`. */
function findTag(url: string) {
  for (const node of document.querySelectorAll<HTMLScriptElement>(
    "script[src]"
  )) {
    if (node.src === url) {
      return node;
    }
  }
  return null;
}

function settle(script: Script, status: "ready" | "error") {
  script.status = status;
  if (script.owned) {
    script.node.setAttribute("data-status", status);
  }
  notify();
}

/** Waits for the tag's load or error. A tag that has been replaced since is ignored. */
function watch(script: Script) {
  const { node } = script;
  const onEvent = (event: Event) => {
    if (script.node === node && script.status === "loading") {
      settle(script, event.type === "load" ? "ready" : "error");
    }
  };
  node.addEventListener("load", onEvent);
  node.addEventListener("error", onEvent);
}

/**
 * How a tag the hook didn't add has done, as far as the browser can tell:
 * once the page has loaded and the request has finished, it has run. A
 * failure shows only where the browser shares the server's answer (a file
 * from the page's own origin, not in Safari); elsewhere a finished request
 * counts as run, even a failed one. `null` while that can't be known yet.
 */
function outcomeOf(node: HTMLScriptElement): "ready" | "error" | null {
  if (document.readyState !== "complete") {
    return null;
  }
  const [entry] = performance.getEntriesByName(
    node.src,
    "resource"
  ) as PerformanceResourceTiming[];
  if (!entry) {
    return null;
  }
  return (entry.responseStatus ?? 0) >= 400 ? "error" : "ready";
}

function addTag(src: string, id: string | undefined) {
  const node = document.createElement("script");
  node.src = src;
  node.async = true;
  if (id) {
    node.id = id;
  }
  node.setAttribute("data-status", "loading");
  document.body.appendChild(node);
  return node;
}

/** A tag that was in the page already: its outcome if known, else wait for it. */
function adopt(node: HTMLScriptElement): Script {
  const marked = node.getAttribute("data-status");
  if (marked === "ready" || marked === "error") {
    return { node, owned: false, status: marked, users: 0 };
  }
  const outcome = marked ? null : outcomeOf(node);
  const script: Script = {
    node,
    owned: false,
    status: outcome ?? "loading",
    users: 0,
  };
  if (script.status === "loading") {
    watch(script);
    if (!marked && document.readyState !== "complete") {
      // Its load may have fired before the hook was here: the page's own
      // load event comes after every script in it has run.
      window.addEventListener(
        "load",
        () => {
          const later = outcomeOf(node);
          if (later && script.node === node && script.status === "loading") {
            settle(script, later);
          }
        },
        { once: true }
      );
    }
  }
  return script;
}

/** Starts using a script: finds or adds its tag, or tries a failed one again. */
function acquire(src: string, id: string | undefined) {
  const url = urlOf(src);
  let script = scripts.get(url);
  if (!script) {
    const found = findTag(url);
    script = found
      ? adopt(found)
      : { node: addTag(src, id), owned: true, status: "loading", users: 0 };
    if (script.owned) {
      watch(script);
    }
    scripts.set(url, script);
    notify();
  } else if (script.status === "error") {
    // A new mount tries again with a fresh tag; every user sees `loading`.
    if (script.owned) {
      script.node.remove();
    }
    script.node = addTag(src, id);
    script.owned = true;
    script.status = "loading";
    watch(script);
    notify();
  }
  script.users += 1;
  return url;
}

/** Stops using a script; with `remove`, the last user out takes the hook's tag away. */
function release(url: string, remove: boolean) {
  const script = scripts.get(url);
  if (!script) {
    return;
  }
  script.users -= 1;
  if (!(remove && script.owned && script.users === 0)) {
    return;
  }
  // A microtask later: Strict Mode's second mount, or a component taking
  // the URL over in the same commit, is using it again by then.
  queueMicrotask(() => {
    if (script.users === 0 && scripts.get(url) === script) {
      script.node.remove();
      scripts.delete(url);
      notify();
    }
  });
}

/**
 * Loads an external script once (a `<script async>` added to `<body>`) and
 * reports its status. Components loading the same URL share one element
 * and one status, and a tag already in the page for it is used, not added
 * again.
 * @param src - The script's URL. `null` loads nothing (the status is `idle`).
 * @param options - An `id` for the element, whether to wait, and whether to remove it on unmount.
 * @returns `"idle"` with no `src` or while loading is held off, `"loading"`, then `"ready"` or `"error"`. A failed script is tried again by the next component that mounts with it.
 */
export function useScript(
  src: string | null,
  options?: UseScriptOptions
): UseScriptStatus {
  const load = src && !options?.shouldPreventLoad ? src : null;

  const status = React.useSyncExternalStore(
    subscribe,
    () => (load ? (scripts.get(urlOf(load))?.status ?? "loading") : "idle"),
    () => (load ? "loading" : "idle")
  );

  const latest = React.useRef(options);
  useIsomorphicLayoutEffect(() => {
    latest.current = options;
  });

  // Before the first paint, so a retried script shows `loading`, not its old `error`.
  useIsomorphicLayoutEffect(() => {
    if (!load) {
      return;
    }
    const url = acquire(load, latest.current?.id);
    return () => {
      release(url, latest.current?.removeOnUnmount ?? false);
    };
  }, [load]);

  return status;
}

export type { UseScriptOptions, UseScriptStatus };
