"use client";

import { useState } from "react";
import { Check, ChevronLeft, Pencil, Plus } from "lucide-react";
import { SUGGESTED_TAGS, type Item, type Tag } from "@/lib/domain";
import { useAppState } from "@/lib/app-state";
import { useConfirm } from "@/lib/use-confirm";
import { saveWithFeedback } from "@/lib/save";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TagChip, TagDot } from "./tag-chip";
import { TagEditForm } from "./tag-edit-form";

// An item's tags as chips, with one popover to toggle, find, create and edit
// them. Every toggle saves straight away, like the other inline edits on the
// item page.
export function ItemTagsField({ item, className }: { item: Item; className?: string }) {
  const { tags, setTags, updateTag, deleteTag } = useAppState();
  const { confirm, dialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Tag | null>(null);

  const selected = new Set(item.tags.map((t) => t.id));
  const needle = query.trim().toLowerCase();
  const matches = tags.filter((t) => t.name.toLowerCase().includes(needle));
  const exact = tags.some((t) => t.name.toLowerCase() === needle);
  const suggestions = tags.length === 0 && !needle ? SUGGESTED_TAGS : [];

  const toggle = (tag: Tag) =>
    saveWithFeedback(() =>
      setTags(item.id, { tagIds: selected.has(tag.id) ? [...selected].filter((id) => id !== tag.id) : [...selected, tag.id] }),
    );

  const addNew = (name: string) => {
    saveWithFeedback(() => setTags(item.id, { tagIds: [...selected], newTags: [name] }));
    setQuery("");
  };

  const remove = async (tag: Tag) => {
    const ok = await confirm({
      title: `Delete “${tag.name}”?`,
      description: "It comes off every item that has it. The items themselves stay.",
      confirmLabel: "Delete tag",
      destructive: true,
    });
    if (!ok) return;
    await deleteTag(tag.id);
    setEditing(null);
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {item.tags.map((tag) => (
        <TagChip key={tag.id} tag={tag} />
      ))}
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setQuery("");
            setEditing(null);
          }
        }}
      >
        <PopoverTrigger
          className="inline-flex h-5 items-center gap-0.5 rounded-full border border-dashed border-border px-2 text-caption2 text-muted-foreground outline-none transition-colors hover:border-foreground/30 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Edit tags"
        >
          <Plus className="size-3" aria-hidden />
          {item.tags.length ? "Tag" : "Add tag"}
        </PopoverTrigger>
        <PopoverContent className="w-64 p-2">
          {editing ? (
            <div className="flex flex-col gap-3 p-1">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex items-center gap-1 self-start text-caption text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="size-3.5" aria-hidden />
                Tags
              </button>
              <TagEditForm
                key={editing.id}
                tag={editing}
                onChange={async (patch) => setEditing(await updateTag(editing.id, patch))}
                onDelete={() => remove(editing)}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <Input
                autoFocus
                aria-label="Find or create a tag"
                placeholder="Find or create a tag"
                value={query}
                maxLength={40}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || !needle) return;
                  e.preventDefault();
                  const match = tags.find((t) => t.name.toLowerCase() === needle);
                  if (match) {
                    if (!selected.has(match.id)) toggle(match);
                    setQuery("");
                  } else addNew(query.trim());
                }}
                className="mb-1"
              />
              <ul className="flex max-h-60 flex-col overflow-y-auto">
                {matches.map((tag) => (
                  <li key={tag.id} className="group flex items-center rounded-md hover:bg-raised">
                    <button
                      type="button"
                      aria-pressed={selected.has(tag.id)}
                      onClick={() => toggle(tag)}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-footnote outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <TagDot color={tag.color} />
                      <span className="min-w-0 flex-1 truncate text-foreground">{tag.name}</span>
                      <Check className={cn("size-3.5 shrink-0 text-accent", !selected.has(tag.id) && "invisible")} aria-hidden />
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${tag.name}`}
                      onClick={() => setEditing(tag)}
                      className="mr-1 flex size-6 shrink-0 items-center justify-center rounded text-faint outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Pencil className="size-3" aria-hidden />
                    </button>
                  </li>
                ))}
                {needle && !exact && (
                  <li>
                    <button
                      type="button"
                      onClick={() => addNew(query.trim())}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-footnote text-accent outline-none hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      <span className="truncate">Create “{query.trim()}”</span>
                    </button>
                  </li>
                )}
              </ul>
              {suggestions.length > 0 && (
                <div className="flex flex-col gap-1.5 px-1 pt-1">
                  <span className="text-caption2 text-muted-foreground">Suggestions</span>
                  <div className="flex flex-wrap gap-1">
                    {suggestions.map((name) => (
                      <button
                        key={name}
                        type="button"
                        onClick={() => addNew(name)}
                        className="rounded-full border border-border px-2 py-0.5 text-caption2 text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </PopoverContent>
      </Popover>
      {dialog}
    </div>
  );
}
