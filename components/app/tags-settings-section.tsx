"use client";

import { useState } from "react";
import { ChevronRight, Plus, Tags } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { useCurrency } from "@/lib/auth-context";
import { type Tag, type TagColor, formatWholePrice, tagSummaries } from "@/lib/domain";
import { useConfirm } from "@/lib/use-confirm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TagDot } from "./tag-chip";
import { TagCreateForm, TagEditForm } from "./tag-edit-form";

// Settings' list of every tag, with what its items cost a month. Each row
// opens the same edit form the item page's tag picker uses; the last row
// creates a new one.
export function TagsSettingsSection() {
  const { tags, items, createTag, updateTag, deleteTag } = useAppState();
  const [creating, setCreating] = useState(false);
  const currency = useCurrency();
  const { confirm, dialog } = useConfirm();
  const summaries = tagSummaries(items);

  const remove = async (tag: Tag) => {
    const ok = await confirm({
      title: `Delete “${tag.name}”?`,
      description: "It comes off every item that has it. The items themselves stay.",
      confirmLabel: "Delete tag",
      destructive: true,
    });
    if (ok) await deleteTag(tag.id);
  };

  const create = async (name: string, color?: TagColor) => {
    const created = (await createTag(name, color)) !== null;
    if (created) setCreating(false);
    return created;
  };

  const newTagRow = (
    <Popover open={creating} onOpenChange={setCreating}>
      <PopoverTrigger className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left text-callout text-accent outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring">
        <Plus className="size-4 shrink-0" aria-hidden />
        New tag
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <TagCreateForm onCreate={create} />
      </PopoverContent>
    </Popover>
  );

  return (
    <section className="mb-10 last:mb-0">
      <h2 className="mb-3 text-caption2 font-medium uppercase tracking-widest text-faint">Tags</h2>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Tags className="size-4 text-muted-foreground" />
            Your tags
          </CardTitle>
          <CardDescription>Group items your own way, like Car, Shared or Business. Create one here or from any item.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="-mx-2 flex flex-col">
              {tags.map((tag) => {
                const summary = summaries.get(tag.id);
                return (
                  <li key={tag.id}>
                    <Popover>
                      <PopoverTrigger className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left outline-none transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring">
                        <TagDot color={tag.color} className="size-2.5" />
                        <span className="min-w-0 flex-1 truncate text-callout text-foreground">{tag.name}</span>
                        <span className="shrink-0 text-footnote tabular-nums text-muted-foreground">
                          {summary
                            ? [
                                `${summary.count} ${summary.count === 1 ? "item" : "items"}`,
                                ...(summary.monthly > 0 ? [`${formatWholePrice(summary.monthly, currency)}/mo`] : []),
                              ].join(" · ")
                            : "Unused"}
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden />
                      </PopoverTrigger>
                      <PopoverContent align="end" className="w-64">
                        <TagEditForm key={tag.id} tag={tag} onChange={(patch) => updateTag(tag.id, patch)} onDelete={() => remove(tag)} />
                      </PopoverContent>
                    </Popover>
                  </li>
                );
              })}
            <li>{newTagRow}</li>
          </ul>
        </CardContent>
      </Card>
      {dialog}
    </section>
  );
}
