"use client";

import { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { usePrimaryCurrency } from "@/lib/auth-context";
import { type Tag, formatWholePrice, tagSummaries } from "@/lib/domain";
import { type PaletteColor } from "@/lib/palette";
import { useConfirm } from "@/lib/use-confirm";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TagDot } from "../tag-chip";
import { TagCreateForm, TagEditForm } from "../tag-edit-form";
import { SettingsSection } from "./settings-list";

// Settings' list of every tag, with what its items cost a month. Each row
// opens the same edit form the item page's tag picker uses; the last row
// creates a new one.
export function TagsSection() {
  const { tags, items, createTag, updateTag, deleteTag } = useAppState();
  const [creating, setCreating] = useState(false);
  const currency = usePrimaryCurrency();
  const { confirm, dialog } = useConfirm();
  const summaries = tagSummaries(items, currency);

  const remove = async (tag: Tag) => {
    const ok = await confirm({
      title: `Delete “${tag.name}”?`,
      description: "It comes off every item that has it. The items themselves stay.",
      confirmLabel: "Delete tag",
      destructive: true,
    });
    if (ok) await deleteTag(tag.id);
  };

  const create = async (name: string, color?: PaletteColor) => {
    const created = (await createTag(name, color)) !== null;
    if (created) setCreating(false);
    return created;
  };

  const newTagRow = (
    <Popover open={creating} onOpenChange={setCreating}>
      <PopoverTrigger className="flex w-full items-center gap-3 text-left text-callout text-accent outline-none transition-colors hover:bg-raised focus-visible:bg-raised">
        <Plus className="size-4 shrink-0" aria-hidden />
        New tag
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <TagCreateForm onCreate={create} />
      </PopoverContent>
    </Popover>
  );

  return (
    <>
      <SettingsSection
        title="Your tags"
        description="Group items your own way, like Car, Shared or Business. Create one here or from any item."
      >
        {tags.map((tag) => {
          const summary = summaries.get(tag.id);
          return (
            <Popover key={tag.id}>
              <PopoverTrigger className="flex w-full items-center gap-3 text-left outline-none transition-colors hover:bg-raised focus-visible:bg-raised">
                <TagDot color={tag.color} className="size-2.5" />
                <span className="min-w-0 flex-1 truncate text-callout text-foreground">{tag.name}</span>
                <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">
                  {summary
                    ? [
                        `${summary.count} ${summary.count === 1 ? "item" : "items"}`,
                        ...(summary.monthly > 0 ? [`${summary.converted ? "≈ " : ""}${formatWholePrice(summary.monthly, currency)}/mo`] : []),
                      ].join(" · ")
                    : "Unused"}
                </span>
                <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64">
                <TagEditForm key={tag.id} tag={tag} onChange={(patch) => updateTag(tag.id, patch)} onDelete={() => remove(tag)} />
              </PopoverContent>
            </Popover>
          );
        })}
        {newTagRow}
      </SettingsSection>
      {dialog}
    </>
  );
}
