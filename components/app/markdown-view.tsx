"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkAlert } from "remark-github-blockquote-alert";
import rehypeHighlight from "rehype-highlight";
import { cn } from "@/lib/utils";

// The one read-only markdown renderer for an item's page - used both for
// the full page and the mini panel's `compact` preview. GFM (tables/
// strikethrough/task lists) + GitHub's exact `> [!NOTE]` alert syntax
// (remarkAlert) + code-block highlighting (rehypeHighlight) - no raw-HTML/
// MDX support, so item content can never inject arbitrary markup.
//
// `compact` only tightens sizing (smaller text/heading scale) - it doesn't
// own how much space the preview gets or how overflow is handled. That's
// the caller's layout to own (see detail-panel.tsx, which gives it the
// panel's actual free flex space and lets it scroll), not something to
// bake a guessed height into here.
export function MarkdownView({
  content,
  compact,
  className,
}: {
  content?: string;
  compact?: boolean;
  className?: string;
}) {
  if (!content) return null;
  return (
    <div
      className={cn(
        "markdown-body",
        compact && "markdown-body-compact",
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkAlert]}
        rehypePlugins={[rehypeHighlight]}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
