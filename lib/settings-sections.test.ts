import { expect, test } from "vitest";
import { SETTINGS_SECTIONS, settingsGroupsFor, settingsSectionsFor } from "./settings-sections";

const slugs = (sections: readonly { slug: string }[]) => sections.map((s) => s.slug).sort();

test("the owner finds every section exactly once across the groups", () => {
  expect(slugs(settingsGroupsFor("owner").flatMap((g) => g.sections))).toEqual(slugs(SETTINGS_SECTIONS));
});

test("a member finds everything but the managers' sections", () => {
  expect(slugs(settingsSectionsFor("member"))).toEqual(slugs(SETTINGS_SECTIONS.filter((s) => !s.managersOnly)));
});

test("no group is shown empty", () => {
  for (const role of ["owner", "member", undefined] as const) {
    expect(settingsGroupsFor(role).every((g) => g.sections.length > 0)).toBe(true);
  }
});
