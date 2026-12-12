import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

// Cancel / confirm for an inline form that performs an action (add stock).
// Edits of existing values autosave instead (lib/save.ts). Compact and
// trailing with a mouse, full-width halves on touch.
export function EditorActions({
  saveLabel = "Save",
  cancelLabel = "Cancel",
  saveVariant = "default",
  saveDisabled,
  busy,
  onSave,
  onCancel,
}: {
  saveLabel?: string;
  saveVariant?: "default" | "warning";
  cancelLabel?: string;
  saveDisabled?: boolean;
  busy?: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" size="field" className="pointer-coarse:flex-1" onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button size="field" variant={saveVariant} className="pointer-coarse:flex-1" disabled={saveDisabled || busy} onClick={onSave}>
        {busy && <Loader2 className="animate-spin" />}
        {saveLabel}
      </Button>
    </div>
  );
}
