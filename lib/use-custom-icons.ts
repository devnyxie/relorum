"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { type CustomIcon, deleteCustomIcon, listCustomIcons, uploadCustomIcon } from "./items-api";

// The user's uploaded icon library, for the icon picker and Settings.
// Loaded fresh whenever `active` turns on, so an upload or delete made
// elsewhere shows up the next time either opens.
export function useCustomIcons({ active = true, onDeleted }: { active?: boolean; onDeleted?: (id: string) => void } = {}) {
  const [icons, setIcons] = useState<CustomIcon[]>([]);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    listCustomIcons()
      .then((list) => !cancelled && setIcons(list))
      // Object storage not configured (503): the library just stays empty.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [active]);

  const upload = useCallback(async (file: File): Promise<CustomIcon | null> => {
    setUploading(true);
    try {
      const created = await uploadCustomIcon(file);
      setIcons((prev) => [created, ...prev]);
      return created;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't upload icon");
      return null;
    } finally {
      setUploading(false);
    }
  }, []);

  const remove = useCallback(async (id: string) => {
    try {
      await deleteCustomIcon(id);
      setIcons((prev) => prev.filter((icon) => icon.id !== id));
      onDeleted?.(id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete icon");
    }
  }, [onDeleted]);

  return { icons, uploading, upload, remove };
}

export const CUSTOM_ICON_ACCEPT = "image/png,image/jpeg,image/webp";
