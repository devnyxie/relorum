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
  | { kind: "auto" };

export const IconSelection = {
  catalog: (iconKey: string): IconSelection => ({ kind: "catalog", iconKey }),
  custom: (customIconId: string): IconSelection => ({ kind: "custom", customIconId }),
  auto: (): IconSelection => ({ kind: "auto" }),
};

/** The only place that knows how a selection becomes a PATCH body. */
export function toIconPatchBody(
  selection: IconSelection,
): { iconKey?: string; customIconId?: string } {
  switch (selection.kind) {
    case "catalog":
      return { iconKey: selection.iconKey };
    case "custom":
      return { customIconId: selection.customIconId };
    case "auto":
      return {};
  }
}
