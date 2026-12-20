import { emojiIconKey } from "./icon-map";

/**
 * A transient UI selection made in IconPickerModal — distinct from
 * `Item.iconKey`/`Item.customIconId` (the persisted wire shape, which
 * legitimately models these as two independent optional fields). Without
 * this module, the picker, the add-item modal, and the detail page would
 * each hand-build `{iconKey?, customIconId?}` object literals — several
 * places all independently having to know "at most one of these, or
 * neither." These three constructors are the only way to produce an
 * `IconSelection`, so nothing outside this module can construct an
 * invalid (both-set) one.
 */
export type IconSelection =
  | { kind: "catalog"; iconKey: string }
  | { kind: "custom"; customIconId: string }
  | { kind: "emoji"; emoji: string }
  | { kind: "auto" };

export const IconSelection = {
  catalog: (iconKey: string): IconSelection => ({ kind: "catalog", iconKey }),
  custom: (customIconId: string): IconSelection => ({ kind: "custom", customIconId }),
  emoji: (emoji: string): IconSelection => ({ kind: "emoji", emoji }),
  auto: (): IconSelection => ({ kind: "auto" }),
};

/** The only place that knows how a selection becomes a PATCH body. */
export function toIconPatchBody(
  selection: IconSelection,
): { iconKey?: string; customIconId?: string } {
  switch (selection.kind) {
    // Both keys always named, so spreading it over stored fields clears the other.
    case "catalog":
      return { iconKey: selection.iconKey, customIconId: undefined };
    case "custom":
      return { iconKey: undefined, customIconId: selection.customIconId };
    // Encoded through the same iconKey channel as "catalog" - see
    // lib/icon-map.ts's emojiIconKey/decodeEmojiIconKey.
    case "emoji":
      return { iconKey: emojiIconKey(selection.emoji), customIconId: undefined };
    case "auto":
      return { iconKey: undefined, customIconId: undefined };
  }
}

