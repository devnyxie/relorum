import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

// The Save / Cancel pair at the foot of every inline editor (item stock
// range, cadence, add stock, history edit, goal progress). One place for the
// touch-sized buttons instead of a hand-rolled recipe per editor.
export function EditorActions({
  saveLabel = "Save",
  saveDisabled,
  busy,
  onSave,
  onCancel,
}: {
  saveLabel?: string;
  saveDisabled?: boolean;
  busy?: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex gap-2">
      <Button className="h-11 flex-1" disabled={saveDisabled || busy} onClick={onSave}>
        {busy && <Loader2 className="animate-spin" />}
        {saveLabel}
      </Button>
      <Button variant="outline" className="h-11 flex-1" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
