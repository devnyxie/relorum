"use client";

import { useEffect, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { EditorView } from "@codemirror/view";
import { syntaxHighlighting } from "@codemirror/language";
import { cn } from "@/lib/utils";
import { markdownHighlightStyle } from "@/lib/markdown/highlight-style";
import { MarkdownView } from "./markdown-view";

// Autosave debounce - long enough that a normal typing burst doesn't spam
// PATCH /items/:id (see buildEditPayload's full-replace body), short enough
// that a page reload right after typing rarely loses anything (a blur/
// unmount always flushes immediately regardless - see below).
const SAVE_DEBOUNCE_MS = 800;

const theme = EditorView.theme({
  "&": {
    fontSize: "13px",
    color: "var(--foreground)",
    backgroundColor: "transparent",
  },
  ".cm-content": {
    fontFamily: "var(--font-sans)",
    lineHeight: "1.7",
    caretColor: "var(--accent)",
    outline: "none",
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

type Mode = "write" | "preview";

// The item page's "Page" section - a GitHub-style Write/Preview markdown
// editor (matching how GitHub's own issue/PR editor works, per the user's
// "GitHub-like, no MDX" brief). Write is a plain @codemirror/lang-markdown
// source editor with standard tag-based syntax coloring (see
// lib/markdown/highlight-style.ts) - no custom decoration/hide-mark logic,
// which is what an earlier "live preview" attempt built and which turned
// out to be too fragile in real use (unclickable regions, invisible
// cursor, crashes). Preview reuses MarkdownView, the same renderer used
// everywhere else a page is displayed read-only.
export function ItemPageEditor({
  page,
  onSave,
}: {
  page?: string;
  onSave: (page: string) => void;
}) {
  const [value, setValue] = useState(page ?? "");
  const [mode, setMode] = useState<Mode>(() =>
    page && page.trim() ? "preview" : "write",
  );
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  // A save arriving from elsewhere (item switch, external refresh) should
  // replace local content - but never while there's an unsaved edit in
  // flight, which would otherwise clobber what the user just typed.
  useEffect(() => {
    if (pendingRef.current === null) setValue(page ?? "");
  }, [page]);

  function flush() {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (pendingRef.current !== null) {
      onSaveRef.current(pendingRef.current);
      pendingRef.current = null;
    }
  }

  useEffect(() => flush, []);

  function handleChange(next: string) {
    setValue(next);
    pendingRef.current = next;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-muted-foreground">
          Page
        </span>
        <div className="flex shrink-0 gap-1 rounded-lg border border-border p-1">
          {(["write", "preview"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "rounded-md px-2.5 py-1 text-[12px] font-medium capitalize transition-colors",
                mode === m
                  ? "bg-accent/15 text-accent"
                  : "text-muted-foreground hover:bg-raised hover:text-foreground",
              )}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-72 rounded-lg border border-border bg-card/30 px-4 py-3 text-[13px] transition-colors focus-within:border-accent focus-within:bg-card/50 focus-within:ring-1 focus-within:ring-accent/25">
        {mode === "write" ? (
          <CodeMirror
            value={value}
            onChange={handleChange}
            onBlur={flush}
            theme={theme}
            height="17rem"
            minHeight="17rem"
            maxHeight="48rem"
            basicSetup={{
              lineNumbers: false,
              foldGutter: false,
              highlightActiveLine: false,
              highlightActiveLineGutter: false,
              autocompletion: false,
              closeBrackets: false,
            }}
            extensions={[
              markdown({ codeLanguages: languages, addKeymap: false }),
              syntaxHighlighting(markdownHighlightStyle),
              EditorView.lineWrapping,
            ]}
            placeholder="Write a page for this item - headings, lists, `code`, and GitHub-style > [!NOTE] callouts all render in Preview."
          />
        ) : value.trim() ? (
          <MarkdownView content={value} />
        ) : (
          <p className="text-[13px] text-faint">
            Nothing to preview yet - switch to Write to add some.
          </p>
        )}
      </div>
    </div>
  );
}
