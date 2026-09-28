import { emojiIconKey } from "./icon-map";
import type { IconSelection } from "./icon-selection";
import type { GoalIconInput } from "./goals-api";

// Converts whatever IconPickerModal hands back into the two wire fields a
// goal actually stores (see goals-api.ts's GoalIconInput) - the same
// conversion server/items/icon.go's SetIcon effectively does for items via
// toIconPatchBody. Shared by goal-form-modal.tsx (creation) and
// goal-detail-sheet.tsx (editing an existing goal's icon inline) so the
// switch lives in exactly one place.
export function goalIconInputFromSelection(selection: IconSelection): GoalIconInput {
  switch (selection.kind) {
    case "catalog":
      return { iconKey: selection.iconKey, customIconId: undefined };
    case "custom":
      return { iconKey: undefined, customIconId: selection.customIconId };
    case "emoji":
      return { iconKey: emojiIconKey(selection.emoji), customIconId: undefined };
    case "auto":
      return { iconKey: undefined, customIconId: undefined };
  }
}
