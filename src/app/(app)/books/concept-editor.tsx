"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AutosaveDoc } from "@/client/autosave-doc";
import { plainText, type RichDoc } from "@/shared/rich-text";
import { loadConceptAction, saveConceptAction } from "./actions";

export interface Heading {
  level: number;
  text: string;
}

/** The document's headings in order, for the panel's "jump to" list. */
export function headingsOf(doc: RichDoc): Heading[] {
  return doc.content
    .filter((n) => n.type === "heading")
    .map((n) => ({
      level: typeof n.attrs?.level === "number" ? n.attrs.level : 1,
      text: plainText(n).trim(),
    }))
    .filter((h) => h.text);
}

/** The Concept with autosave (see AutosaveDoc), on its page or in the side panel. */
export function ConceptEditor({
  bookId,
  initial,
  version,
  idPrefix = "concept",
  onHeadings,
}: {
  bookId: string;
  initial: RichDoc;
  version: number;
  idPrefix?: string;
  /** Called with the document's headings whenever they change (the Concept page's panel). */
  onHeadings?: (headings: Heading[]) => void;
}) {
  const save = useCallback(
    (body: RichDoc, v: number) => saveConceptAction(bookId, body, v),
    [bookId],
  );
  const load = useCallback(() => loadConceptAction(bookId), [bookId]);
  const onDocChange = useCallback((doc: RichDoc) => onHeadings?.(headingsOf(doc)), [onHeadings]);
  return (
    <AutosaveDoc
      docKey={`concept:${bookId}`}
      initial={initial}
      version={version}
      save={save}
      load={load}
      label="Concept"
      idPrefix={idPrefix}
      onDocChange={onDocChange}
    />
  );
}

/** href of the current page with the Concept panel opened or closed. */
function usePanelHref(open: boolean): string {
  const pathname = usePathname();
  const params = new URLSearchParams(useSearchParams().toString());
  if (open) params.set("panel", "concept");
  else params.delete("panel");
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function ConceptPanelToggle() {
  const open = useSearchParams().get("panel") === "concept";
  const href = usePanelHref(!open);
  return (
    <Link
      href={href}
      scroll={false}
      className="btn"
      aria-controls="concept-panel"
      aria-expanded={open}
      aria-label={open ? "Close Concept panel" : "Open Concept beside"}
    >
      {open ? "Concept ›" : "‹ Concept"}
    </Link>
  );
}

/** The Concept in a side panel, open while the URL has `?panel=concept`. */
export function ConceptPanel({ bookId }: { bookId: string }) {
  const pathname = usePathname();
  const open = useSearchParams().get("panel") === "concept" && !pathname.endsWith("/concept");
  const closeHref = usePanelHref(false);
  const [loaded, setLoaded] = useState<
    { body: RichDoc; version: number } | { error: string } | null
  >(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!open) {
      setLoaded(null);
      return;
    }
    let live = true;
    void loadConceptAction(bookId).then((r) => {
      if (!live) return;
      setLoaded(
        r.body && r.version !== undefined
          ? { body: r.body, version: r.version }
          : { error: r.error ?? "Could not load the Concept." },
      );
    });
    return () => {
      live = false;
    };
  }, [open, bookId]);

  useEffect(() => {
    if (open && window.matchMedia("(max-width: 900px)").matches) heading.current?.focus();
  }, [open]);

  if (!open) return null;
  return (
    <aside id="concept-panel" className="concept-panel" aria-labelledby="concept-panel-title">
      <div className="p-head">
        <h2 id="concept-panel-title" ref={heading} tabIndex={-1}>
          Concept
        </h2>
        <Link href={closeHref} scroll={false} className="iconbtn" aria-label="Close">
          ›
        </Link>
      </div>
      {!loaded && <p className="p-empty">Loading…</p>}
      {loaded && "error" in loaded && <p className="error">{loaded.error}</p>}
      {loaded && "body" in loaded && (
        <div className="doc">
          <ConceptEditor
            bookId={bookId}
            initial={loaded.body}
            version={loaded.version}
            idPrefix="panel"
          />
        </div>
      )}
    </aside>
  );
}

/**
 * The Concept tab, as the Desk lays out a document: its headings in the left panel to jump
 * to, the text in the document column.
 */
export function ConceptDesk({
  bookId,
  initial,
  version,
}: {
  bookId: string;
  initial: RichDoc;
  version: number;
}) {
  const [headings, setHeadings] = useState<Heading[]>(() => headingsOf(initial));
  const jump = (i: number) => {
    const el = document.querySelectorAll(".doc .tiptap h1, .doc .tiptap h2, .doc .tiptap h3")[i];
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="desk">
      <aside className="panel" aria-labelledby="concept-headings-title">
        <div className="p-head">
          <h2 id="concept-headings-title">Concept</h2>
        </div>
        {headings.length === 0 ? (
          <p className="p-empty">Headings in the Concept appear here, to jump to.</p>
        ) : (
          <ul className="p-nav" aria-label="Headings">
            {headings.map((h, i) => (
              <li key={`${i}-${h.text}`}>
                <a
                  href="#"
                  className={`h${h.level}`}
                  onClick={(e) => {
                    e.preventDefault();
                    jump(i);
                  }}
                >
                  {h.text}
                </a>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <main className="main">
        <div className="doc">
          <div className="eyebrow">Concept</div>
          <ConceptEditor
            bookId={bookId}
            initial={initial}
            version={version}
            onHeadings={setHeadings}
          />
        </div>
      </main>
    </div>
  );
}
