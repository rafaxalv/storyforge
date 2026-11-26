/**
 * Rich text is stored as ProseMirror JSON (what TipTap's `getJSON()` produces), limited to
 * an allowlist of node and mark types. The server parses every document with
 * `parseRichText()` before storing it: unknown types fail, unknown keys and attributes are
 * dropped, nesting follows TipTap's schema, and text length, depth and size are capped.
 * Nothing here produces HTML.
 *
 * Two node sets: "concept" (the Concept and standing rules: StarterKit formats only) and
 * "library" (library documents: the same plus tables and http/https/mailto links).
 */

export const RICH_TEXT_NODES = [
  "doc",
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "horizontalRule",
  "hardBreak",
  "text",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
] as const;
export const RICH_TEXT_MARKS = ["bold", "italic", "strike", "link"] as const;

type NodeType = (typeof RICH_TEXT_NODES)[number];
type MarkType = (typeof RICH_TEXT_MARKS)[number];

export type NodeSet = "concept" | "library";

export interface RichMark {
  type: MarkType;
  attrs?: { href: string };
}

export interface RichNode {
  type: NodeType;
  attrs?: Record<string, number | number[] | null>;
  content?: RichNode[];
  text?: string;
  marks?: RichMark[];
}

export interface RichDoc extends RichNode {
  type: "doc";
  content: RichNode[];
}

export const MAX_DEPTH = 20;
export const MAX_JSON_BYTES = 1_000_000;
export const LIBRARY_MAX_JSON_BYTES = 3_000_000;
export const CONCEPT_MAX_CHARS = 200_000;
export const RULE_MAX_CHARS = 10_000;
export const LINK_MAX_CHARS = 2_000;
/** Protocols a link may use, in the editor and on the server. */
export const LINK_PROTOCOLS = ["http:", "https:", "mailto:"] as const;

export class RichTextError extends Error {
  constructor(public readonly reason: "schema" | "size" | "empty") {
    super(
      reason === "size"
        ? "The text is too long."
        : reason === "empty"
          ? "Write something first."
          : "The text has formatting that is not allowed.",
    );
    this.name = "RichTextError";
  }
}

export function emptyDoc(): RichDoc {
  return { type: "doc", content: [{ type: "paragraph" }] };
}

/** True for an absolute http, https or mailto URL of reasonable length. */
export function isAllowedHref(href: unknown): href is string {
  if (typeof href !== "string" || href.length === 0 || href.length > LINK_MAX_CHARS) return false;
  // No spaces or control characters anywhere (they hide tricks like "java\tscript:").
  if (/[\u0000- \u007f]/.test(href)) return false;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return (LINK_PROTOCOLS as readonly string[]).includes(url.protocol);
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isNodeType = (v: unknown): v is NodeType =>
  typeof v === "string" && (RICH_TEXT_NODES as readonly string[]).includes(v);

const isMarkType = (v: unknown): v is MarkType =>
  typeof v === "string" && (RICH_TEXT_MARKS as readonly string[]).includes(v);

interface Budget {
  chars: number;
}

const CONCEPT_BLOCKS: readonly NodeType[] = [
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "blockquote",
  "horizontalRule",
];
const LIBRARY_BLOCKS: readonly NodeType[] = [...CONCEPT_BLOCKS, "table"];
const INLINE: readonly NodeType[] = ["text", "hardBreak"];

interface Schema {
  children: Record<NodeType, readonly NodeType[]>;
  marks: readonly MarkType[];
}

/**
 * Which children each node may hold, as in TipTap's StarterKit and table schemas. A
 * document that breaks these rules would be rejected or emptied by the editor on load.
 */
function schemaFor(blocks: readonly NodeType[], marks: readonly MarkType[]): Schema {
  return {
    marks,
    children: {
      doc: blocks,
      paragraph: INLINE,
      heading: INLINE,
      bulletList: ["listItem"],
      orderedList: ["listItem"],
      listItem: blocks,
      blockquote: blocks,
      horizontalRule: [],
      hardBreak: [],
      text: [],
      table: blocks.includes("table") ? ["tableRow"] : [],
      tableRow: blocks.includes("table") ? ["tableHeader", "tableCell"] : [],
      tableHeader: blocks,
      tableCell: blocks,
    },
  };
}

const SCHEMAS: Record<NodeSet, Schema> = {
  concept: schemaFor(CONCEPT_BLOCKS, ["bold", "italic", "strike"]),
  library: schemaFor(LIBRARY_BLOCKS, ["bold", "italic", "strike", "link"]),
};

/** Nodes that need at least one child (`listItem+`, `block+`, `tableRow+`, …). */
const NON_EMPTY: readonly NodeType[] = [
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
];

const smallInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

function cleanAttrs(
  type: NodeType,
  attrs: unknown,
): Record<string, number | number[] | null> | undefined {
  const a = isRecord(attrs) ? attrs : {};
  if (type === "heading") {
    if (a.level !== 1 && a.level !== 2 && a.level !== 3) throw new RichTextError("schema");
    return { level: a.level };
  }
  if (type === "orderedList") {
    if (a.start === undefined || a.start === null) return { start: 1 };
    if (!smallInt(a.start, 0, 100_000)) throw new RichTextError("schema");
    return { start: a.start };
  }
  if (type === "tableCell" || type === "tableHeader") {
    const colspan = a.colspan ?? 1;
    const rowspan = a.rowspan ?? 1;
    if (!smallInt(colspan, 1, 50) || !smallInt(rowspan, 1, 500)) throw new RichTextError("schema");
    const widths = a.colwidth;
    const colwidth =
      Array.isArray(widths) && widths.every((w) => smallInt(w, 1, 5_000))
        ? (widths as number[])
        : null;
    return { colspan, rowspan, colwidth };
  }
  return undefined;
}

function cleanMark(m: unknown, schema: Schema): RichMark {
  if (!isRecord(m) || !isMarkType(m.type) || !schema.marks.includes(m.type))
    throw new RichTextError("schema");
  if (m.type !== "link") return { type: m.type };
  const href = isRecord(m.attrs) ? m.attrs.href : undefined;
  if (!isAllowedHref(href)) throw new RichTextError("schema");
  return { type: "link", attrs: { href } };
}

function cleanNode(
  input: unknown,
  parent: NodeType,
  depth: number,
  budget: Budget,
  schema: Schema,
): RichNode {
  if (depth > MAX_DEPTH) throw new RichTextError("schema");
  if (!isRecord(input) || !isNodeType(input.type) || !schema.children[parent].includes(input.type))
    throw new RichTextError("schema");
  const type = input.type;

  if (type === "text") {
    if (typeof input.text !== "string" || input.text.length === 0)
      throw new RichTextError("schema");
    budget.chars += input.text.length;
    const node: RichNode = { type, text: input.text };
    if (input.marks !== undefined) {
      if (!Array.isArray(input.marks)) throw new RichTextError("schema");
      const marks = input.marks.map((m) => cleanMark(m, schema));
      if (marks.length > 0) node.marks = marks;
    }
    return node;
  }

  const node: RichNode = { type };
  const attrs = cleanAttrs(type, input.attrs);
  if (attrs) node.attrs = attrs;
  if (input.marks !== undefined) throw new RichTextError("schema");
  if (input.content !== undefined && !Array.isArray(input.content))
    throw new RichTextError("schema");
  const content = (input.content ?? []).map((c: unknown) =>
    cleanNode(c, type, depth + 1, budget, schema),
  );
  if (NON_EMPTY.includes(type) && content.length === 0) throw new RichTextError("schema");
  // A list item starts with a paragraph (StarterKit: `paragraph block*`).
  if (type === "listItem" && content[0]?.type !== "paragraph") throw new RichTextError("schema");
  if (content.length > 0) node.content = content;
  return node;
}

/** Number of text characters in a parsed document. */
export function textLength(doc: RichNode): number {
  let n = doc.text?.length ?? 0;
  for (const child of doc.content ?? []) n += textLength(child);
  return n;
}

const BLOCK_JOINED: readonly NodeType[] = [
  "doc",
  "bulletList",
  "orderedList",
  "blockquote",
  "table",
  "tableRow",
  "listItem",
  "tableCell",
  "tableHeader",
];

/** Plain text of a document, blocks separated by blank lines (for previews and tests). */
export function plainText(doc: RichNode): string {
  if (doc.type === "text") return doc.text ?? "";
  if (doc.type === "hardBreak") return "\n";
  const inner = (doc.content ?? []).map(plainText);
  return BLOCK_JOINED.includes(doc.type) ? inner.join("\n\n") : inner.join("");
}

/** A document of plain paragraphs from text with blank lines between them (small forms). */
export function docFromText(text: string): RichDoc {
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paras.length === 0) return emptyDoc();
  return {
    type: "doc",
    content: paras.map((p) => ({
      type: "paragraph",
      content: p
        .split("\n")
        .flatMap((line, i): RichNode[] => [
          ...(i > 0 ? [{ type: "hardBreak" as const }] : []),
          ...(line ? [{ type: "text" as const, text: line }] : []),
        ]),
    })),
  };
}

/**
 * Parses untrusted input into an allowed document. Throws RichTextError ("schema" for
 * disallowed structure, "size" past `maxChars` or the JSON size cap, "empty" when
 * `required` and there is no text). `nodes` picks the node set (default "concept").
 */
export function parseRichText(
  input: unknown,
  opts: { maxChars: number; required?: boolean; nodes?: NodeSet },
): RichDoc {
  const schema = SCHEMAS[opts.nodes ?? "concept"];
  const maxBytes = opts.nodes === "library" ? LIBRARY_MAX_JSON_BYTES : MAX_JSON_BYTES;
  let raw = input;
  if (typeof raw === "string") {
    if (raw.length > maxBytes) throw new RichTextError("size");
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      throw new RichTextError("schema");
    }
  } else if (JSON.stringify(raw ?? null).length > maxBytes) {
    throw new RichTextError("size");
  }
  if (!isRecord(raw) || raw.type !== "doc" || !Array.isArray(raw.content))
    throw new RichTextError("schema");
  const budget: Budget = { chars: 0 };
  const content = raw.content.map((c) => cleanNode(c, "doc", 1, budget, schema));
  if (budget.chars > opts.maxChars) throw new RichTextError("size");
  if (opts.required && budget.chars === 0) throw new RichTextError("empty");
  return { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] };
}
