"use client";

import { useCallback, useEffect, useState } from "react";
import type { Estimate } from "@/lib/types";

const STORAGE_KEY = "property-estimate-history";

/** Shared hook: estimate history persisted in localStorage. */
export function useEstimateHistory() {
  const [history, setHistory] = useState<Estimate[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setHistory(JSON.parse(raw) as Estimate[]);
    } catch {
      /* corrupted storage: start fresh */
    }
  }, []);

  const persist = useCallback((next: Estimate[]) => {
    setHistory(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage full/unavailable: history still works for the session */
    }
  }, []);

  const add = useCallback(
    (estimate: Estimate) => persist([estimate, ...history].slice(0, 50)),
    [history, persist],
  );
  const addMany = useCallback(
    (estimates: Estimate[]) => persist([...estimates, ...history].slice(0, 50)),
    [history, persist],
  );
  const clear = useCallback(() => persist([]), [persist]);

  return { history, add, addMany, clear };
}
