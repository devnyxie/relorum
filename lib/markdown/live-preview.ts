import { syntaxTree } from "@codemirror/language";
import { type EditorState, RangeSetBuilder, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, WidgetType } from "@codemirror/view";

// Obsidian-style live preview, built directly on the parser's own syntax
// tree (@lezer/markdown, already parsing every keystroke for
// markdownHighlightStyle's coloring) rather than a separate DOM-diffing
// layer - that's what made the earlier live-preview attempt fragile
// (unclickable regions, invisible cursor, crashes). Marks (#, **, `, [],
// etc.) are always styled by markdownHighlightStyle; this plugin only
// decides whether the mark CHARACTERS themselves are drawn. Plain marks
// are hidden via a zero-width Decoration.replace({}) - no widget - so the
// underlying text position mapping never changes: clicking anywhere near
// a hidden mark lands the cursor in the real text at a real offset, which
// is exactly what makes the enclosing node's range "contain" the
// selection and re-reveal the raw syntax for editing. A few block-level
// constructs (horizontal rules, tables, GH alerts) use an actual widget
// instead, since there's no way to "style the real characters" into
// looking like a rule or a table grid - those follow the same
// reveal-on-cursor-overlap rule as everywhere else. Task checkboxes are
// the one exception: they're always live (see below), matching Obsidian.
//
// A StateField, not a ViewPlugin: CM6 requires block decorations (the
// table widget spans multiple lines) to come from a StateField - a
// ViewPlugin throws "Block decorations may not be specified via plugins"
// the instant one appears. That also means this recomputes over the
// whole document rather than just the visible range on every change,
// which is the right tradeoff for a personal item description (never
// remotely large enough for that to matter) over hand-rolling a
// view/state split for one feature.

const HIDE = Decoration.replace({});

const ALERT_TYPES: Record<string, { label: string; color: string }> = {
  NOTE: { label: "Note", color: "var(--type-subscription)" },
  TIP: { label: "Tip", color: "var(--type-consumable)" },
  IMPORTANT: { label: "Important", color: "var(--accent)" },
  WARNING: { label: "Warning", color: "var(--type-durable)" },
  CAUTION: { label: "Caution", color: "var(--destructive)" },
};
const ALERT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i;

class AlertLabelWidget extends WidgetType {
  constructor(private readonly type: keyof typeof ALERT_TYPES) {
    super();
  }
  eq(other: AlertLabelWidget) {
    return other.type === this.type;
  }
  toDOM() {
    const meta = ALERT_TYPES[this.type];
    const span = document.createElement("span");
    span.textContent = meta.label;
    span.style.color = meta.color;
    span.style.fontWeight = "600";
    span.style.fontSize = "0.85em";
    span.style.textTransform = "uppercase";
    span.style.letterSpacing = "0.02em";
    return span;
  }
}

class HorizontalRuleWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const hr = document.createElement("hr");
    hr.style.border = "none";
    hr.style.borderTop = "1px solid var(--border-strong)";
    hr.style.margin = "0.6em 0";
    return hr;
  }
}

// Always visible/interactive, unlike every other widget here - a
// checkbox's own state IS the "rendered" form, there's no separate raw
// mode to fall back into while its line is being edited (matches
// Obsidian: you can click a task's checkbox while your cursor is
// anywhere else on that same line).
class TaskCheckboxWidget extends WidgetType {
  constructor(
    private readonly checked: boolean,
    private readonly pos: number,
  ) {
    super();
  }
  eq(other: TaskCheckboxWidget) {
    return other.checked === this.checked && other.pos === this.pos;
  }
  toDOM(view: EditorView) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = this.checked;
    input.style.margin = "0 0.4em 0 0";
    input.style.verticalAlign = "middle";
    input.style.accentColor = "var(--accent)";
    input.addEventListener("mousedown", (e) => e.preventDefault());
    input.addEventListener("click", () => {
      view.dispatch({
        changes: { from: this.pos, to: this.pos + 1, insert: this.checked ? " " : "x" },
      });
    });
    return input;
  }
  ignoreEvent() {
    return false;
  }
}

class TableWidget extends WidgetType {
  constructor(
    private readonly rows: string[][],
    private readonly from: number,
  ) {
    super();
  }
  eq(other: TableWidget) {
    return other.from === this.from && JSON.stringify(other.rows) === JSON.stringify(this.rows);
  }
  toDOM(view: EditorView) {
    const table = document.createElement("table");
    table.style.borderCollapse = "collapse";
    table.style.margin = "0.4em 0";
    table.style.fontSize = "0.95em";
    table.style.cursor = "text";
    this.rows.forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      for (const cellText of row) {
        const cell = document.createElement(rowIndex === 0 ? "th" : "td");
        cell.textContent = cellText;
        cell.style.border = "1px solid var(--border-strong)";
        cell.style.padding = "4px 10px";
        cell.style.textAlign = "left";
        cell.style.fontWeight = rowIndex === 0 ? "600" : "400";
        tr.appendChild(cell);
      }
      table.appendChild(tr);
    });
    // Block replace decorations don't map click coordinates back to a
    // position inside them reliably (there's no visual row-by-row source
    // mapping for a rendered <table> the way there is for inline text) -
    // so a click here explicitly moves the cursor into the table's source
    // range instead of relying on the editor's default click handling.
    // That alone is enough: the next render sees the selection overlap
    // and swaps this widget for the raw pipe-delimited text underneath,
    // which is then just normal, precisely-clickable text.
    table.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: this.from } });
      view.focus();
    });
    return table;
  }
}

function overlapsSelection(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some((r) => r.from <= to && r.to >= from);
}

function buildDecorations(state: EditorState): DecorationSet {
  const items: { from: number; to: number; deco: Decoration }[] = [];
  const tree = syntaxTree(state);
  const doc = state.doc;

  tree.iterate({
    enter: (nodeRef) => {
      const node = nodeRef.node;
      switch (node.name) {
        case "HeaderMark": {
          const parent = node.parent;
          if (!parent || overlapsSelection(state, parent.from, parent.to)) return;
          // Swallow one trailing space so hiding "#" doesn't leave a
          // leading gap before the heading text.
          let end = node.to;
          if (doc.sliceString(end, end + 1) === " ") end += 1;
          items.push({ from: node.from, to: end, deco: HIDE });
          return;
        }
        case "EmphasisMark":
        case "StrikethroughMark": {
          const parent = node.parent;
          if (!parent || overlapsSelection(state, parent.from, parent.to)) return;
          items.push({ from: node.from, to: node.to, deco: HIDE });
          return;
        }
        case "CodeMark": {
          // Only inline `code` marks hide - a fenced ``` block's fence
          // stays visible as block chrome, same as Obsidian.
          const parent = node.parent;
          if (!parent || parent.name !== "InlineCode") return;
          if (overlapsSelection(state, parent.from, parent.to)) return;
          items.push({ from: node.from, to: node.to, deco: HIDE });
          return;
        }
        case "HorizontalRule": {
          if (overlapsSelection(state, node.from, node.to)) return;
          items.push({
            from: node.from,
            to: node.to,
            deco: Decoration.replace({ widget: new HorizontalRuleWidget() }),
          });
          return;
        }
        case "TaskMarker": {
          const text = doc.sliceString(node.from, node.to);
          const checked = /\[[xX]\]/.test(text);
          items.push({
            from: node.from,
            to: node.to,
            deco: Decoration.replace({
              widget: new TaskCheckboxWidget(checked, node.from + 1),
            }),
          });
          return;
        }
        case "Table": {
          if (overlapsSelection(state, node.from, node.to)) return;
          const rows: string[][] = [];
          for (const rowNode of [
            ...node.getChildren("TableHeader"),
            ...node.getChildren("TableRow"),
          ].sort((a, b) => a.from - b.from)) {
            rows.push(
              rowNode
                .getChildren("TableCell")
                .map((cell) => doc.sliceString(cell.from, cell.to).trim()),
            );
          }
          if (rows.length === 0) return;
          items.push({
            from: node.from,
            to: node.to,
            // block: true - a table spans multiple lines, which a plain
            // inline replace decoration can't swallow.
            deco: Decoration.replace({ widget: new TableWidget(rows, node.from), block: true }),
          });
          return false; // Don't also process its cells/delimiters below.
        }
        case "Link":
        case "Image": {
          const parent = node.parent;
          const grandparent = parent?.parent;
          const text = doc.sliceString(node.from, node.to);
          const match = node.name === "Link" ? ALERT_RE.exec(text) : null;
          // A GitHub-style alert only counts as the very first thing in
          // a blockquote (`> [!NOTE]` on the quote's opening line) -
          // anywhere else `[!NOTE]` is just an ordinary (if incomplete)
          // link and falls through to the generic per-mark hiding below.
          const isAlert =
            match &&
            parent?.name === "Paragraph" &&
            grandparent?.name === "Blockquote" &&
            node.from === parent.from;
          if (isAlert && match && grandparent) {
            if (overlapsSelection(state, node.from, node.to)) return;
            const type = match[1].toUpperCase() as keyof typeof ALERT_TYPES;
            const color = ALERT_TYPES[type].color;
            items.push({
              from: node.from,
              to: node.to,
              deco: Decoration.replace({ widget: new AlertLabelWidget(type) }),
            });
            const lineFrom = doc.lineAt(grandparent.from).number;
            const lineTo = doc.lineAt(grandparent.to).number;
            for (let ln = lineFrom; ln <= lineTo; ln++) {
              const line = doc.line(ln);
              items.push({
                from: line.from,
                to: line.from,
                deco: Decoration.line({
                  attributes: {
                    style: `border-left: 2px solid ${color}; background: color-mix(in oklch, ${color}, transparent 92%); padding-left: 0.6em;`,
                  },
                }),
              });
            }
            return false; // Don't also hide its LinkMark children below.
          }
          return;
        }
        case "LinkMark":
        case "URL": {
          // Covers regular links, images (the "!" lives inside the same
          // opening LinkMark as "["), and autolinks (<https://...>).
          const enclosing = node.parent;
          if (
            !enclosing ||
            (enclosing.name !== "Link" &&
              enclosing.name !== "Image" &&
              enclosing.name !== "Autolink")
          )
            return;
          if (overlapsSelection(state, enclosing.from, enclosing.to)) return;
          items.push({ from: node.from, to: node.to, deco: HIDE });
          return;
        }
      }
    },
  });

  items.sort((a, b) => a.from - b.from || a.to - b.to);
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to, deco } of items) builder.add(from, to, deco);
  return builder.finish();
}

const liveMarkdownField = StateField.define<DecorationSet>({
  create(state) {
    return buildDecorations(state);
  },
  update(value, tr) {
    if (!tr.docChanged && !tr.selection) return value;
    return buildDecorations(tr.state);
  },
  provide: (field) => EditorView.decorations.from(field),
});

export const liveMarkdownPreview = liveMarkdownField;
