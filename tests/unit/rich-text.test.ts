import { describe, expect, it } from "vitest";
import {
  CONCEPT_MAX_CHARS,
  RichTextError,
  emptyDoc,
  parseRichText,
  plainText,
  textLength,
} from "@/shared/rich-text";

const opts = { maxChars: CONCEPT_MAX_CHARS };
const doc = (...content: unknown[]) => ({ type: "doc", content });
const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string, marks?: unknown[]) =>
  marks ? { type: "text", text, marks } : { type: "text", text };

function reason(input: unknown, o: { maxChars: number; required?: boolean } = opts): string {
  try {
    parseRichText(input, o);
  } catch (err) {
    if (err instanceof RichTextError) return err.reason;
    throw err;
  }
  return "ok";
}

describe("book-profile: Concept is rich text with a fixed set of formats", () => {
  it("accepts the allowed StarterKit subset as TipTap writes it", () => {
    const input = doc(
      { type: "heading", attrs: { level: 2, id: null }, content: [t("Title")] },
      p(
        t("bold", [{ type: "bold" }]),
        t(" and "),
        t("both", [{ type: "italic" }, { type: "strike" }]),
      ),
      { type: "paragraph", attrs: { textAlign: null } },
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [p(t("one"))] }],
      },
      {
        type: "orderedList",
        attrs: { start: 3, type: null },
        content: [{ type: "listItem", content: [p(t("three"))] }],
      },
      { type: "blockquote", content: [p(t("quoted"), { type: "hardBreak" }, t("next"))] },
      { type: "horizontalRule" },
    );
    const out = parseRichText(input, opts);
    expect(out.content[0]).toEqual({ type: "heading", attrs: { level: 2 }, content: [t("Title")] });
    expect(out.content[2]).toEqual({ type: "paragraph" });
    expect(out.content[4]?.attrs).toEqual({ start: 3 });
    expect(textLength(out)).toBe("Titlebold and bothonethreequotednext".length);
    expect(parseRichText(JSON.stringify(input), opts)).toEqual(out);
  });

  it("drops unknown keys", () => {
    const out = parseRichText(doc({ ...p(t("x")), evil: "<script>" }), opts);
    expect(JSON.stringify(out)).not.toContain("script");
  });

  it.each([
    ["a link mark", doc(p(t("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }])))],
    ["inline code", doc(p(t("x", [{ type: "code" }])))],
    ["a code block", doc({ type: "codeBlock", content: [t("x")] })],
    ["an image", doc({ type: "image", attrs: { src: "http://evil" } })],
    ["raw HTML as a node", doc({ type: "html", content: "<img onerror=alert(1)>" })],
    ["heading level 4", doc({ type: "heading", attrs: { level: 4 }, content: [t("x")] })],
    ["a nested doc", doc(doc(p(t("x"))))],
    ["text directly in the doc", doc(t("x"))],
    ["a list item outside a list", doc({ type: "listItem", content: [p(t("x"))] })],
    ["a paragraph inside a paragraph", doc(p(p(t("x"))))],
    [
      "a heading inside a heading",
      doc({ type: "heading", attrs: { level: 1 }, content: [p(t("x"))] }),
    ],
    ["a paragraph in a list (not in an item)", doc({ type: "bulletList", content: [p(t("x"))] })],
    ["an empty list", doc({ type: "bulletList", content: [] })],
    [
      "a list item without a paragraph first",
      doc({
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [
              { type: "bulletList", content: [{ type: "listItem", content: [p(t("x"))] }] },
            ],
          },
        ],
      }),
    ],
    ["content under a hard break", doc(p({ type: "hardBreak", content: [t("x")] }))],
    ["text without text", doc(p({ type: "text" }))],
    ["content that is not an array", doc({ type: "paragraph", content: "x" })],
    ["a string that is not JSON", "<p>hello</p>"],
    ["not a doc", p(t("x"))],
    ["null", null],
  ])("Disallowed content: rejects %s", (_name, input) => {
    expect(reason(input)).toBe("schema");
  });

  it("rejects documents nested too deep", () => {
    let node: unknown = p(t("x"));
    for (let i = 0; i < 25; i++) node = { type: "blockquote", content: [node] };
    expect(reason(doc(node))).toBe("schema");
  });

  it("Too large: rejects text past the limit and oversized JSON", () => {
    expect(reason(doc(p(t("a".repeat(11)))), { maxChars: 10 })).toBe("size");
    expect(reason(doc(p(t("a".repeat(10)))), { maxChars: 10 })).toBe("ok");
    expect(reason("x".repeat(1_000_001))).toBe("size");
  });

  it("required documents need text", () => {
    expect(reason(emptyDoc(), { maxChars: 10, required: true })).toBe("empty");
    expect(reason(doc(), opts)).toBe("ok");
    expect(parseRichText(doc(), opts)).toEqual(emptyDoc());
  });

  it("plain text keeps paragraphs apart", () => {
    expect(plainText(parseRichText(doc(p(t("a")), p(t("b"))), opts))).toBe("a\n\nb");
  });
});

describe("research-library: library node set (tables and links)", () => {
  const lib = { maxChars: 300_000, nodes: "library" as const };
  const link = (href: unknown) =>
    doc(p(t("x", [{ type: "link", attrs: { href, target: "_blank", rel: "x" } }])));
  const cell = (type: string, text: string) => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null },
    content: [p(t(text))],
  });
  const table = {
    type: "table",
    content: [
      { type: "tableRow", content: [cell("tableHeader", "Year"), cell("tableHeader", "Fact")] },
      { type: "tableRow", content: [cell("tableCell", "1835"), cell("tableCell", "Malê Revolt")] },
    ],
  };

  it.each(["https://example.com/a?b=1#c", "http://example.com", "mailto:someone@example.com"])(
    "keeps the link %s and drops other attributes",
    (href) => {
      const out = parseRichText(link(href), lib);
      expect(out.content[0]?.content?.[0]?.marks).toEqual([{ type: "link", attrs: { href } }]);
    },
  );

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "java\tscript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "file:///etc/passwd",
    "/relative/path",
    "example.com",
    "",
    42,
    "https://" + "a".repeat(2_000),
  ])("Unsafe link: refuses %j", (href) => {
    expect(() => parseRichText(link(href), lib)).toThrow(RichTextError);
  });

  it("keeps a table with header and body cells", () => {
    const out = parseRichText(doc(table), lib);
    expect(out.content[0]?.type).toBe("table");
    expect(plainText(out)).toContain("Malê Revolt");
  });

  it.each([
    ["a cell outside a row", doc({ type: "table", content: [cell("tableCell", "x")] })],
    ["a row outside a table", doc({ type: "tableRow", content: [cell("tableCell", "x")] })],
    [
      "text directly in a cell",
      doc({
        type: "table",
        content: [{ type: "tableRow", content: [{ type: "tableCell", content: [t("x")] }] }],
      }),
    ],
    ["an empty table", doc({ type: "table", content: [] })],
    [
      "a silly colspan",
      doc({
        type: "table",
        content: [
          { type: "tableRow", content: [{ ...cell("tableCell", "x"), attrs: { colspan: 9999 } }] },
        ],
      }),
    ],
  ])("refuses %s", (_name, input) => {
    expect(() => parseRichText(input, lib)).toThrow(RichTextError);
  });

  it("the Concept set still refuses tables and links", () => {
    expect(() => parseRichText(doc(table), opts)).toThrow(RichTextError);
    expect(() => parseRichText(link("https://example.com"), opts)).toThrow(RichTextError);
  });
});
