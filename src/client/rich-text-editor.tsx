"use client";

import { TableKit } from "@tiptap/extension-table";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useMemo } from "react";
import { isAllowedHref, type NodeSet, type RichDoc } from "@/shared/rich-text";

/**
 * The one rich-text editor (TipTap 3). Its schema matches the server's node sets in
 * src/shared/rich-text.ts:
 * - "concept": StarterKit cut down to paragraphs, headings 1–3, lists, quotes, rules, bold,
 *   italic, strike (no links, code, code blocks or underline);
 * - "library": the same plus tables and links limited to http, https and mailto.
 * Pasted HTML is reduced to these types by the editor's schema, and the server validates
 * again. Content is only ever rendered by ProseMirror, never as an HTML string.
 */
function extensionsFor(nodes: NodeSet) {
  const library = nodes === "library";
  return [
    StarterKit.configure({
      code: false,
      codeBlock: false,
      underline: false,
      heading: { levels: [1, 2, 3] },
      link: library
        ? {
            openOnClick: false,
            autolink: true,
            linkOnPaste: true,
            protocols: ["http", "https", "mailto"],
            defaultProtocol: "https",
            isAllowedUri: (url) => isAllowedHref(url),
            HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
          }
        : false,
    }),
    ...(library ? [TableKit.configure({ table: { resizable: false } })] : []),
  ];
}

interface Props {
  initial: RichDoc;
  label: string;
  editable?: boolean;
  /** Which formats the editor allows; must match the server's node set for this field. */
  nodes?: NodeSet;
  onChange?: (doc: RichDoc) => void;
  /** Called once the editor exists (focus management, tests). */
  onReady?: (editor: Editor) => void;
  minHeight?: string;
}

export default function RichTextEditor({
  initial,
  label,
  editable = true,
  nodes = "concept",
  onChange,
  onReady,
  minHeight,
}: Props) {
  const extensions = useMemo(() => extensionsFor(nodes), [nodes]);
  const editor = useEditor({
    extensions,
    content: initial,
    editable,
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        ...(minHeight ? { style: `min-height: ${minHeight}` } : {}),
      },
    },
    onUpdate: ({ editor: e }) => onChange?.(e.getJSON() as RichDoc),
  });

  useEffect(() => {
    if (editor && onReady) onReady(editor);
  }, [editor, onReady]);

  return (
    <div className={editable ? "editor" : "editor read-only"}>
      {editable && editor && <Toolbar editor={editor} nodes={nodes} />}
      <EditorContent editor={editor} />
    </div>
  );
}

interface ToolButton {
  label: string;
  text: string;
  active: boolean;
  run: () => void;
  disabled?: boolean;
}

function Toolbar({ editor, nodes }: { editor: Editor; nodes: NodeSet }) {
  const chain = () => editor.chain().focus();
  const buttons: ToolButton[] = [
    {
      label: "Bold",
      text: "B",
      active: editor.isActive("bold"),
      run: () => chain().toggleBold().run(),
    },
    {
      label: "Italic",
      text: "I",
      active: editor.isActive("italic"),
      run: () => chain().toggleItalic().run(),
    },
    {
      label: "Strike",
      text: "S",
      active: editor.isActive("strike"),
      run: () => chain().toggleStrike().run(),
    },
    ...([1, 2, 3] as const).map((level) => ({
      label: `Heading ${level}`,
      text: `H${level}`,
      active: editor.isActive("heading", { level }),
      run: () => chain().toggleHeading({ level }).run(),
    })),
    {
      label: "Bullet list",
      text: "•",
      active: editor.isActive("bulletList"),
      run: () => chain().toggleBulletList().run(),
    },
    {
      label: "Numbered list",
      text: "1.",
      active: editor.isActive("orderedList"),
      run: () => chain().toggleOrderedList().run(),
    },
    {
      label: "Quote",
      text: "❝",
      active: editor.isActive("blockquote"),
      run: () => chain().toggleBlockquote().run(),
    },
    {
      label: "Horizontal rule",
      text: "―",
      active: false,
      run: () => chain().setHorizontalRule().run(),
    },
  ];
  if (nodes === "library") {
    const inTable = editor.isActive("table");
    buttons.push(
      {
        label: "Link",
        text: "Link",
        active: editor.isActive("link"),
        run: () => {
          if (editor.isActive("link")) {
            chain().extendMarkRange("link").unsetLink().run();
            return;
          }
          const href = window.prompt("Link address (https://, http:// or mailto:)", "https://");
          if (href && isAllowedHref(href)) chain().extendMarkRange("link").setLink({ href }).run();
        },
      },
      {
        label: "Insert table",
        text: "Table",
        active: inTable,
        disabled: inTable,
        run: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
    );
    if (inTable)
      buttons.push(
        { label: "Add row", text: "+Row", active: false, run: () => chain().addRowAfter().run() },
        {
          label: "Add column",
          text: "+Col",
          active: false,
          run: () => chain().addColumnAfter().run(),
        },
        { label: "Delete row", text: "−Row", active: false, run: () => chain().deleteRow().run() },
        {
          label: "Delete column",
          text: "−Col",
          active: false,
          run: () => chain().deleteColumn().run(),
        },
        {
          label: "Delete table",
          text: "×Table",
          active: false,
          run: () => chain().deleteTable().run(),
        },
      );
  }
  return (
    <div className="editor-toolbar" role="toolbar" aria-label="Formatting">
      {buttons.map((b) => (
        <button
          key={b.label}
          type="button"
          aria-label={b.label}
          title={b.label}
          aria-pressed={b.active}
          disabled={b.disabled}
          onClick={b.run}
        >
          {b.text}
        </button>
      ))}
    </div>
  );
}
