"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const noSubscription = () => () => {};

// A page whose state lives in its query string, remembered for the tab's
// session: arriving with a bare URL (the sidebar link) brings back the last
// query, so leaving the page and coming back keeps the view. `ready` stays
// false until that restore is done, so nothing loads the default view first.
export function useRememberedQuery(storageKey: string) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const hydrated = useSyncExternalStore(noSubscription, () => true, () => false);
  const stored = hydrated ? (sessionStorage.getItem(storageKey) ?? "") : "";
  const restoring = query === "" && stored !== "";

  useEffect(() => {
    if (!hydrated) return;
    if (restoring) router.replace(`${pathname}?${stored}`, { scroll: false });
    else sessionStorage.setItem(storageKey, query);
  }, [hydrated, restoring, stored, query, storageKey, pathname, router]);

  // Stored before navigating, so clearing every filter isn't mistaken for
  // a bare arrival and restored.
  const setQuery = useCallback(
    (next: URLSearchParams) => {
      const qs = next.toString();
      sessionStorage.setItem(storageKey, qs);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [storageKey, pathname, router],
  );

  return { searchParams, setQuery, ready: hydrated && !restoring };
}
