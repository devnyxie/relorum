import { CategoryDot } from "@/components/app/category-dot";
import { NameChip, NameRow } from "./name-row";
import type { Streams } from "./use-streams";

export function CategoryFilter({ streams }: { streams: Streams }) {
  const { categories, picked, toggle, showAll } = streams;
  return (
    <NameRow picked={picked}>
      <NameChip pressed={picked === null} onClick={showAll}>
        All
      </NameChip>
      {categories.map((c) => (
        <NameChip key={c.key} pressed={picked === c.key} faded={picked !== null && picked !== c.key} onClick={() => toggle(c.key)}>
          <CategoryDot color={c.color} className="size-2.5" />
          {c.category}
        </NameChip>
      ))}
    </NameRow>
  );
}
