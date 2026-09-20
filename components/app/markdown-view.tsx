"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { remarkAlert } from "remark-github-blockquote-alert";
import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { cn } from "@/lib/utils";

// Raw HTML in a description renders as real HTML (rehypeRaw) - GitHub's
// own behavior - but every node still passes through rehypeSanitize
// first, so a <script>, an inline event handler, or a javascript: URL
// never actually executes; only a fixed, safe attribute/tag set survives.
// rehypeHighlight runs LAST, after sanitizing, so its own `hljs`/`hljs-*`
// classNames never need allow-listing - they're added to an already-clean
// tree. `svg`/`path` exist only because remarkAlert generates its callout
// icon at the remark stage, before sanitize ever runs, so - like any other
// node in the tree - it needs to be in the allow-list too, not because
// it's more trusted. `mark`/`u` are just missing from the otherwise
// GitHub-derived default list despite being exactly as safe as the
// `b`/`i`/`kbd`/`sub` etc. it already allows.
const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "svg", "path", "mark", "u"],
  attributes: {
    ...defaultSchema.attributes,
    div: [...(defaultSchema.attributes?.div ?? []), ["className", /^markdown-alert/]],
    p: [...(defaultSchema.attributes?.p ?? []), ["className", "markdown-alert-title"]],
    svg: ["viewBox", "width", "height", ["ariaHidden", "true"], ["className", "octicon"]],
    path: ["d"],
  },
};

// The one read-only markdown renderer for an item's description - used by
// the item detail page and the admin development preview. GFM (tables/
// strikethrough/task lists) + GitHub's exact `> [!NOTE]` alert syntax
// (remarkAlert) + raw HTML (sanitized) + code-block highlighting.
export function MarkdownView({
  content,
  className,
}: {
  content?: string;
  className?: string;
}) {
  if (!content) return null;
  return (
    <div className={cn("markdown-body", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkAlert]}
        rehypePlugins={[rehypeRaw, [rehypeSanitize, sanitizeSchema], rehypeHighlight]}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
