// Guardrails for the UI rules the release-QA pass established.
//
//   node scripts/check-ui-rules.mjs
//
// 1. No arbitrary font sizes (text-[13px]) - use the named type scale in
//    app/globals.css (caption2 ... hero).
// 2. No raw <input>/<select>/<textarea> outside components/ui: use the shadcn
//    components (Input, NativeSelect, Textarea, InputGroup, Field). Existing
//    exceptions are listed below as a ratchet - a file may use fewer raw
//    controls than listed, never more, and new files may use none. When you
//    migrate one, lower its number (or delete the entry).
// 3. Currency addons use <MoneyAddon>, never the raw ISO code
//    (<InputGroupText>{currency}</InputGroupText>) - amounts show symbols.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOTS = ["app", "components"];
const RAW_CONTROL_BASELINE = {
  "components/app/inline-editable.tsx": 4, // the inline-edit state machine itself
  "components/app/add-item-modal.tsx": 4, // tinted pill selects
  "components/app/transactions-filter-bar.tsx": 1, // pill search
  "components/app/settings-app.tsx": 1,
  "components/app/item-list.tsx": 1, // toolbar sort pill
  "components/app/icon-picker-modal.tsx": 1, // hidden file input
};

function* tsxFiles(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* tsxFiles(path);
    else if (path.endsWith(".tsx")) yield path;
  }
}

const problems = [];
for (const root of ROOTS) {
  for (const file of tsxFiles(root)) {
    const rel = relative(".", file);
    const src = readFileSync(file, "utf8");

    const arbitrary = src.match(/text-\[[0-9.]+(?:px|rem)\]/g) ?? [];
    if (arbitrary.length) problems.push(`${rel}: ${arbitrary.length} arbitrary font size(s) (${[...new Set(arbitrary)].join(", ")})`);

    if (/<InputGroupText[^>]*>\s*\{currency\}\s*<\/InputGroupText>/.test(src)) problems.push(`${rel}: raw currency code in an addon - use MoneyAddon`);

    if (rel.startsWith("components/ui/")) continue;
    const raw = (src.match(/<(input|select|textarea)\b/g) ?? []).length;
    const allowed = RAW_CONTROL_BASELINE[rel] ?? 0;
    if (raw > allowed) problems.push(`${rel}: ${raw} raw form control(s), allowed ${allowed} - use components/ui instead`);
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("UI rules OK");
