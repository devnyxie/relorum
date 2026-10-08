"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { Tag, TagColor } from "./domain";
import { useAuth } from "./auth-context";
import { createTag as apiCreateTag, deleteTag as apiDeleteTag, getTags, updateTag as apiUpdateTag } from "./tags-api";

const byName = (a: Tag, b: Tag) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

// The user's tags. Items carry their own copies of their tags, so a rename,
// recolour or delete is reported back through onUpdated/onDeleted for the
// items state to follow. How many items a tag has and what they cost is
// derived from the items themselves (see tagSummaries in lib/domain.ts).
export function useTags({ onUpdated, onDeleted }: { onUpdated: (tag: Tag) => void; onDeleted: (id: string) => void }) {
  const { user } = useAuth();
  const [tags, setTags] = useState<Tag[]>([]);

  useEffect(() => {
    if (!user) {
      setTags([]);
      return;
    }
    getTags()
      .then((list) => setTags(list.map(({ id, name, color }) => ({ id, name, color })).sort(byName)))
      .catch(() => toast.error("Couldn't load your tags"));
  }, [user]);

  // Folds in tags the server created on the fly (tagging an item with a new name).
  const rememberTags = useCallback((seen: Tag[]) => {
    setTags((prev) => {
      const known = new Set(prev.map((t) => t.id));
      const fresh = seen.filter((t) => !known.has(t.id));
      return fresh.length ? [...prev, ...fresh].sort(byName) : prev;
    });
  }, []);

  const createTag = useCallback(async (name: string, color?: TagColor) => {
    try {
      const tag = await apiCreateTag({ name, color });
      setTags((prev) => [...prev, tag].sort(byName));
      return tag;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the tag");
      return null;
    }
  }, []);

  const updateTag = useCallback(
    async (id: string, patch: { name?: string; color?: TagColor }) => {
      try {
        const tag = await apiUpdateTag(id, patch);
        setTags((prev) => prev.map((t) => (t.id === id ? tag : t)).sort(byName));
        onUpdated(tag);
        return tag;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't update the tag");
        return null;
      }
    },
    [onUpdated],
  );

  const deleteTag = useCallback(
    async (id: string) => {
      try {
        await apiDeleteTag(id);
        setTags((prev) => prev.filter((t) => t.id !== id));
        onDeleted(id);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Couldn't delete the tag");
      }
    },
    [onDeleted],
  );

  return { tags, rememberTags, createTag, updateTag, deleteTag };
}
