"use client";

import { useEffect, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { EditorView } from "@codemirror/view";
import { syntaxHighlighting } from "@codemirror/language";
import { markdownHighlightStyle } from "@/lib/markdown/highlight-style";
import { liveMarkdownPreview } from "@/lib/markdown/live-preview";
import { FileText } from "lucide-react";
import { InfoTooltip } from "@/components/ui/tooltip";

// Autosave debounce - long enough that a normal typing burst doesn't spam
// PATCH /items/:id (see buildEditPayload's full-replace body), short enough
// that a page reload right after typing rarely loses anything (a blur/
// unmount always flushes immediately regardless - see below).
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
  onSave: (page: string) => void | Promise<void>;
}) {
  const [value, setValue] = useState(page ?? "");
  const pendingRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  // A save arriving from elsewhere (item switch, external refresh) should
  // replace local content - but never while there's an unsaved edit in
  // flight, which would otherwise clobber what the user just typed.
  useEffect(() => {
    if (pendingRef.current === null) setValue(page ?? "");
  }, [page]);

  // Saves are strictly serialized - never more than one PATCH in flight at
  // once. Firing them overlapping let responses land out of order, and
  // since each is a full-replace of the item, whichever happened to
  // resolve LAST silently overwrote newer text with stale content - a
  // real race a fast typist could trigger. pendingRef only clears once a
  // save actually *succeeds* for that exact value, not merely once it's
  // dispatched, so the prop-sync effect above can never clobber an edit
  // that hasn't been confirmed saved yet.
  async function flush() {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (savingRef.current || pendingRef.current === null) return;
    const toSave = pendingRef.current;
    savingRef.current = true;
    try {
      await onSaveRef.current(toSave);
    } finally {
      savingRef.current = false;
    }
    if (pendingRef.current === toSave) {
      pendingRef.current = null;
    } else {
      // More typing happened while that save was in flight - send the
      // latest now rather than waiting for the next debounce/blur.
      flush();
    }
  }

  useEffect(() => {
    return () => {
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleChange(next: string) {
    setValue(next);
    pendingRef.current = next;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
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
