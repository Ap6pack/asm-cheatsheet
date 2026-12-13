import { persist, type PersistOptions, type PersistStorage } from "zustand/middleware";

/**
 * A storage event can still be queued when the user clicks in a second tab.
 * Apply each action to the latest snapshot, preserving deletions as well as
 * additions. The adapter must remain synchronous for rehydrate-before-set.
 */
export function syncedPersist<T extends object>(
  init: (set: (update: Partial<T> | ((state: T) => Partial<T>)) => void, get: () => T) => T,
  options: Pick<PersistOptions<T>, "name" | "version" | "migrate">
) {
  let lastRead: string | null = null;
  let initial: T;
  let local: Storage | undefined;
  try {
    if (typeof window !== "undefined") local = window.localStorage;
  } catch {
    // Storage is unavailable in some private browsing contexts.
  }

  const storage: PersistStorage<T> | undefined = local && {
    getItem(key) {
      const raw = local.getItem(key);
      const snapshot = raw && JSON.parse(raw);
      if ((snapshot?.version ?? 0) > (options.version ?? 0)) {
        throw new Error("Saved by a newer version of ASM Cheatsheet");
      }
      lastRead = raw;
      return snapshot;
    },
    setItem(key, value) {
      const raw = JSON.stringify(value);
      local.setItem(key, raw);
      lastRead = raw;
    },
    removeItem(key) {
      local.removeItem(key);
      lastRead = null;
    },
  };

  return persist<T>((save, get, api) => {
    initial = init((update) => {
      if (local && local.getItem(options.name) !== lastRead) {
        api.persist.rehydrate();
        if (!api.persist.hasHydrated()) return;
      }
      save(update);
    }, get);
    return initial;
  }, {
    ...options,
    storage,
    merge: (data) => ({ ...initial, ...(data as Partial<T>) }),
  });
}
