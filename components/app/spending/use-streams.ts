import { useMemo, useState } from "react";
import { amountOf, type SpendingCategory, type SpendingHistory } from "@/lib/spending-history";
import { raiseThin } from "@/lib/raise-thin";
import type { Layer } from "./bands";
import { useGlide } from "./use-glide";

// In px; thinner than this a category can't be seen.
const THINNEST = 4;

export interface Streams {
  categories: SpendingCategory[];
  picked: string | null;
  // Picking the same one again shows everything.
  toggle: (key: string) => void;
  showAll: () => void;
  // The number on top of each month.
  amounts: number[];
  // As drawn now, and where that is heading.
  layers: Layer[];
  goal: Layer[];
}

// Which categories the river shows. Picking one leaves only its stream, at its own scale.
export function useStreams({ months, categories }: SpendingHistory, height: number): Streams {
  const [picked, setPicked] = useState<string | null>(null);

  const { amounts, shares } = useMemo(() => {
    const amounts = months.map((m) => amountOf(m, picked));
    const largest = Math.max(...amounts, 1);
    const byMonth = months.map((m) =>
      raiseThin(categories.map((c) => (picked === null || picked === c.key ? amountOf(m, c.key) / largest : 0)), THINNEST / height),
    );
    return { amounts, shares: categories.flatMap((_, i) => byMonth.map((month) => month[i])) };
  }, [months, categories, picked, height]);
  const drawn = useGlide(shares);
  const [layers, goal] = useMemo(() => {
    const layersOf = (all: number[]): Layer[] =>
      categories.map(({ key, color }, i) => ({ key, color, heights: all.slice(i * months.length, (i + 1) * months.length).map((share) => share * height) }));
    return [layersOf(drawn), layersOf(shares)];
  }, [months, categories, height, drawn, shares]);

  return {
    categories,
    picked,
    toggle: (key) => setPicked(key === picked ? null : key),
    showAll: () => setPicked(null),
    amounts,
    layers,
    goal,
  };
}
