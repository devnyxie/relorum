export type NumericKind = "decimal" | "integer";

// Keeps digits and, for decimals, a single separator. A comma becomes a dot,
// since Polish keyboards type "12,50". Nothing in the app takes negatives.
export function sanitizeNumeric(text: string, kind: NumericKind): string {
  let out = "";
  let separator = false;
  for (const ch of text.replace(/,/g, ".")) {
    if (ch >= "0" && ch <= "9") out += ch;
    else if (ch === "." && kind === "decimal" && !separator) {
      out += ch;
      separator = true;
    }
  }
  return out;
}

// Props for any text input holding a number. Not type="number": Safari and
// Firefox let letters through it, and it rejects a decimal comma.
export function numericInput(kind: NumericKind, onValueChange: (value: string) => void) {
  return {
    type: "text",
    inputMode: kind === "decimal" ? "decimal" : "numeric",
    autoComplete: "off",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onValueChange(sanitizeNumeric(e.target.value, kind)),
  } as const;
}
