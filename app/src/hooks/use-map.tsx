"use client";

import React from "react";

type MapOrEntries<K, V> = Map<K, V> | [K, V][];

interface UseMapActions<K, V> {
  /** Deletes a key. A key that isn't there changes nothing. */
  remove: (key: K) => void;
  /** Empties the map. */
  reset: Map<K, V>["clear"];
  /** Adds or replaces one entry. Setting the value a key already has changes nothing. */
  set: (key: K, value: V) => void;
  /** Replaces every entry with these. */
  setAll: (entries: MapOrEntries<K, V>) => void;
}

type UseMapReturn<K, V> = [
  /**
   * The map, read-only: `get`, `has`, `size`, iteration. Each change is a
   * new map, so it works as an effect's dependency.
   */
  map: Omit<Map<K, V>, "set" | "clear" | "delete">,
  /** The functions that change it. The object and each function are stable across renders. */
  actions: UseMapActions<K, V>,
];

/**
 * A `Map` in state, changed through actions that re-render: a new map on
 * every change, never a mutation.
 * @param initialState - The entries it starts with: a `Map` or an array of `[key, value]` pairs. Read on the first render only.
 */
export function useMap<K, V>(
  initialState: MapOrEntries<K, V> = new Map()
): UseMapReturn<K, V> {
  // Copied once, the way `useState` runs an initializer: a long list of
  // starting entries isn't copied again on every render.
  const [map, setMap] = React.useState(() => new Map(initialState));

  // Built once, so the object itself can go in a dependency list. A change
  // that leaves the map as it was returns the same map, so React bails out
  // and nothing that depends on the map runs again.
  const [actions] = React.useState<UseMapActions<K, V>>(() => ({
    remove: (key) => {
      setMap((prev) => {
        if (!prev.has(key)) {
          return prev;
        }
        const copy = new Map(prev);
        copy.delete(key);
        return copy;
      });
    },
    reset: () => {
      setMap((prev) => (prev.size === 0 ? prev : new Map()));
    },
    set: (key, value) => {
      setMap((prev) => {
        if (prev.has(key) && Object.is(prev.get(key), value)) {
          return prev;
        }
        const copy = new Map(prev);
        copy.set(key, value);
        return copy;
      });
    },
    setAll: (entries) => {
      setMap(new Map(entries));
    },
  }));

  return [map, actions];
}

export type { MapOrEntries, UseMapActions, UseMapReturn };
