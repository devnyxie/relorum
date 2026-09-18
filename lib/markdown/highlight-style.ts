import { HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";

// Colors the markdown source itself while writing - headings/bold/links/
// etc. get distinct colors, marker characters (#, **, `, >, -) stay
// visible but dimmed rather than hidden. Built entirely on @lezer/markdown's
// own tag assignments (its styleTags call already tags every node - see
// node_modules/@lezer/markdown's markdownHighlighting), so this is just a
// color mapping, not custom parsing or decoration logic.
export const markdownHighlightStyle = HighlightStyle.define([
  { tag: tags.heading1, fontWeight: "700", fontSize: "1.3em", color: "var(--foreground)" },
  { tag: tags.heading2, fontWeight: "700", fontSize: "1.15em", color: "var(--foreground)" },
  { tag: tags.heading3, fontWeight: "600", fontSize: "1.05em", color: "var(--foreground)" },
  { tag: [tags.heading4, tags.heading5, tags.heading6], fontWeight: "600", color: "var(--foreground)" },
  { tag: tags.strong, fontWeight: "700", color: "var(--foreground)" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through", color: "var(--faint)" },
  { tag: tags.monospace, fontFamily: "var(--font-mono)", color: "var(--foreground)" },
  { tag: tags.link, color: "var(--accent)", textDecoration: "underline" },
  { tag: tags.url, color: "var(--faint)" },
  { tag: tags.quote, color: "var(--faint)", fontStyle: "italic" },
  { tag: tags.contentSeparator, color: "var(--border-strong)" },
  // The literal syntax characters - "#", "**", "`", ">", "-"/"*" list
  // bullets - stay on screen (unlike the removed live-preview extension's
  // hide-on-blur approach) but read as quiet punctuation, not content.
  { tag: tags.processingInstruction, color: "var(--faint)" },
  { tag: tags.labelName, color: "var(--type-subscription)" },
  { tag: tags.atom, color: "var(--type-consumable)" },
]);
