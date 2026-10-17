"use client";

import { useEffect, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { EditorView } from "@codemirror/view";
import { syntaxHighlighting } from "@codemirror/language";
import { markdownHighlightStyle } from "@/lib/markdown/highlight-style";
import { liveMarkdownPreview } from "@/lib/markdown/live-preview";
import { FileText } from "lucide-react";
import { InfoTooltip } from "@/components/ui/tooltip";
import { useDebouncedSave } from "@/lib/save";

// Long enough that a typing burst doesn't spam PATCH /items/:id, short
// enough that a reload right after typing rarely loses anything.
const SAVE_DEBOUNCE_MS = 800;

const theme = EditorView.theme({
  "&": {
    fontSize: "var(--text-callout)",
    color: "var(--foreground)",
    backgroundColor: "transparent",
  },
  ".cm-content": {
    fontFamily: "var(--font-sans)",
    lineHeight: "1.7",
    caretColor: "var(--accent)",
    outline: "none",
    padding: "0",
  },
  "&.cm-focused": { outline: "none" },
  ".cm-gutters": { display: "none" },
  ".cm-scroller": { fontFamily: "var(--font-sans)" },
  ".cm-placeholder": { color: "var(--faint)" },
  ".cm-cursor, .cm-cursor-primary": {
    borderLeftColor: "var(--accent)",
    borderLeftWidth: "1.5px",
  },
});

// The item page's description - a live markdown editor (Obsidian-style:
// syntax marks hide themselves except on the line/range you're actively
// editing, see lib/markdown/live-preview.ts) rather than a separate
// write/preview mode to switch between. No card border - it reads as part
// of the page's own content, not a boxed form field.
export function ItemPageEditor({
  page,
  onSave,
}: {
  page?: string;
  onSave: (page: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState(page ?? "");
  const { schedule, flush, hasUnsaved } = useDebouncedSave(onSave, SAVE_DEBOUNCE_MS);

  // A newer page from elsewhere replaces local text, never over an edit
  // that isn't confirmed saved yet.
  useEffect(() => {
    if (!hasUnsaved()) setValue(page ?? "");
  }, [page, hasUnsaved]);

  function handleChange(next: string) {
    setValue(next);
    schedule(next);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 px-1 text-footnote font-medium text-muted-foreground">
        <FileText className="size-4" aria-hidden />
        <span>Description</span>
        <InfoTooltip content="Supports advanced formatting: headings, bold/italic, lists, tables, and code blocks." />
      </div>
      <div className="rounded-xl border border-border bg-background/40 px-4 py-3 transition-colors focus-within:border-accent/60">
      <CodeMirror
        value={value}
        onChange={handleChange}
        onBlur={flush}
        theme={theme}
        minHeight="8rem"
        maxHeight="32rem"
        basicSetup={{
          lineNumbers: false,
          foldGutter: false,
          highlightActiveLine: false,
          highlightActiveLineGutter: false,
          autocompletion: false,
          closeBrackets: false,
        }}
        extensions={[
          // base: markdownLanguage (not the markdown() default of strict
          // commonmarkLanguage) - GFM (tables/strikethrough/task lists),
          // matching what MarkdownView (remark-gfm) already renders, so
          // nothing that worked in the old separate Preview mode regresses
          // now that this editor is the only view.
          markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: false }),
          syntaxHighlighting(markdownHighlightStyle),
          liveMarkdownPreview,
          EditorView.lineWrapping,
        ]}
        placeholder="Add a description..."
      />
      </div>
    </div>
  );
}
