"use client";

import { useRef } from "react";
import { ImageUp, Loader2, Trash2 } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { customIconUrl, type CustomIcon } from "@/lib/items-api";
import { CUSTOM_ICON_ACCEPT, useCustomIcons } from "@/lib/use-custom-icons";
import { useConfirm } from "@/lib/use-confirm";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

// The user's uploaded icons, managed on their own: upload here or from any
// icon picker, delete here.
export function CustomIconsSettingsSection() {
  const { forgetCustomIcon } = useAppState();
  const { icons, uploading, upload, remove } = useCustomIcons({ onDeleted: forgetCustomIcon });
  const { confirm, dialog } = useConfirm();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const removeIcon = async (icon: CustomIcon) => {
    const ok = await confirm({
      title: "Delete this icon?",
      description: "Items and goals using it go back to their automatic icon.",
      confirmLabel: "Delete icon",
      destructive: true,
    });
    if (ok) await remove(icon.id);
  };

  return (
    <section className="mb-10 last:mb-0">
      <h2 className="mb-3 text-caption2 font-medium uppercase tracking-widest text-faint">Icons</h2>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ImageUp className="size-4 text-muted-foreground" />
            Your icons
          </CardTitle>
          <CardDescription>Images you can pick for any item or goal. PNG, JPEG or WebP.</CardDescription>
          <CardAction>
            <Button variant="outline" size="sm" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
              {uploading && <Loader2 className="size-3.5 animate-spin" />}
              Upload
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {icons.length === 0 ? (
            <p className="text-footnote text-muted-foreground">No icons yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-3">
              {icons.map((icon) => (
                <li key={icon.id} className="group relative">
                  <img src={customIconUrl(icon.id)} alt="" className="size-14 rounded-xl bg-raised object-contain p-1.5 ring-1 ring-foreground/10" />
                  <button
                    type="button"
                    aria-label="Delete icon"
                    onClick={() => removeIcon(icon)}
                    className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-card text-muted-foreground shadow-sm ring-1 ring-foreground/10 outline-none transition-colors hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept={CUSTOM_ICON_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload(file);
            }}
          />
        </CardContent>
      </Card>
      {dialog}
    </section>
  );
}
