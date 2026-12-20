"use client";

import { useEffect, useState } from "react";
import { fetchSimilar, type LabelMatch, type LabelScope, type Similar, type SimilarOption } from "./labels-api";

// Which of a transaction's similar payments an edit reaches. Unticking a
// row excludes it; a row labelled by hand starts unticked, and ticking it
// asks to overwrite it.
export function useLabelScope(txId: string, enabled: boolean) {
  const [similar, setSimilar] = useState<Similar | null>(null);
  const [match, setMatchState] = useState<LabelMatch>("one");
  const [future, setFuture] = useState(true);
  const [exclude, setExclude] = useState<Set<string>>(new Set());
  const [overwrite, setOverwrite] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchSimilar(txId)
      .then((s) => {
        if (cancelled) return;
        setSimilar(s);
        setMatchState(s.default || "one");
      })
      // Without the options the edit stays this payment's alone.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [txId, enabled]);

  const option: SimilarOption | null = similar?.options.find((o) => o.match === match) ?? null;
  // The other payments the edit reaches.
  const others = option ? option.count - exclude.size - (option.hand - overwrite.size) : 0;

  function setMatch(next: LabelMatch) {
    setMatchState(next);
    setExclude(new Set());
    setOverwrite(new Set());
  }

  function toggle(id: string, hand: boolean, picked: boolean) {
    const [set, update] = hand ? [overwrite, setOverwrite] : [exclude, setExclude];
    const next = new Set(set);
    if (picked === hand) next.add(id);
    else next.delete(id);
    update(next);
  }

  function reset() {
    setMatch(similar?.default || "one");
    setFuture(true);
  }

  // Entries kept by hand are typed anew, so there's nothing future to label.
  const labelsFuture = future && !similar?.by_name;
  const scope: LabelScope | null =
    match === "one" || !option
      ? null
      : { match, exclude: [...exclude], overwrite: [...overwrite], future: labelsFuture };

  return {
    similar,
    available: (similar?.options.length ?? 0) > 0,
    match,
    setMatch,
    option,
    future: labelsFuture,
    setFuture,
    others,
    isPicked: (id: string, hand: boolean) => (hand ? overwrite.has(id) : !exclude.has(id)),
    toggle,
    selectAll: () => setExclude(new Set()),
    someExcluded: exclude.size > 0,
    scope,
    reset,
  };
}

export type LabelScopeState = ReturnType<typeof useLabelScope>;
