"use client";

import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { deleteAvatar, uploadAvatar } from "@/lib/auth-api";
import { useAuth } from "@/lib/auth-context";
import { Button } from "@/components/ui/button";
import { PersonAvatar } from "@/components/app/person-avatar";
import { SettingsRow } from "./settings-list";

export function AvatarRow() {
  const { user, refresh } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  const hasPicture = !!user.avatar_updated_at;

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      await refresh();
      toast.success(done);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update your picture");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsRow
      leading={<PersonAvatar person={user} size="lg" />}
      label="Picture"
      description="Shown to people on this Relorum. A square from the middle of the image is kept."
    >
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) run(() => uploadAvatar(file), "Picture updated");
        }}
      />
      <div className="flex items-center gap-1">
        {hasPicture && (
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(deleteAvatar, "Picture removed")}>
            Remove
          </Button>
        )}
        <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy && <Loader2 className="animate-spin" />}
          {hasPicture ? "Change" : "Upload"}
        </Button>
      </div>
    </SettingsRow>
  );
}
