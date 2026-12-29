import { useProgressStore, useBookmarksStore, useGameStore, useReportStore } from "./index";

export function syncTabs() {
  const stores = [useProgressStore, useBookmarksStore, useGameStore, useReportStore];
  function refresh(event?: StorageEvent) {
    for (const store of stores) {
      if (!store.persist) continue;
      const { name } = store.persist.getOptions();
      if (!event?.key || event.key === name) store.persist.rehydrate();
    }
  }
  window.addEventListener("storage", refresh);
  window.addEventListener("pageshow", refreshOnRestore);
  function refreshOnRestore(event: PageTransitionEvent) {
    if (event.persisted) refresh();
  }
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener("pageshow", refreshOnRestore);
  };
}
