import Link from "next/link";
import type { ReactNode } from "react";
import { LIBRARY_SECTIONS, type LibrarySection } from "@/shared/library";

/** href of a library section, with `?sel=` and any other query values. */
export function libHref(
  bookId: string,
  section: LibrarySection,
  query: Record<string, string | undefined> = {},
): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) q.set(k, v);
  const s = q.toString();
  return `/books/${bookId}/library/${section}${s ? `?${s}` : ""}`;
}

function SectionNav({
  bookId,
  section,
  className,
}: {
  bookId: string;
  section: LibrarySection;
  className: string;
}) {
  return (
    <nav className={className} aria-label="Library sections">
      {LIBRARY_SECTIONS.map((s) => (
        <Link
          key={s.id}
          href={libHref(bookId, s.id)}
          aria-current={s.id === section ? "page" : undefined}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The Library tab, laid out like the Manuscript Desk: the left panel opens with a
 * segmented switcher for the six sections (on narrow screens, above the page), then the
 * section's own list and forms; the main column shows the selected item.
 */
export function LibraryShell({
  bookId,
  section,
  panel,
  children,
}: {
  bookId: string;
  section: LibrarySection;
  panel: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="desk">
      <aside className="panel" aria-label="Library">
        <SectionNav bookId={bookId} section={section} className="seg" />
        {panel}
      </aside>
      <main className="main">
        <div className="page">
          {/* On narrow screens the panel moves below the page, so the switcher shows here. */}
          <SectionNav bookId={bookId} section={section} className="seg seg-narrow" />
          {children}
        </div>
      </main>
    </div>
  );
}

/** A panel heading in Desk style. */
export { PanelNew } from "../library-forms";

export function PanelHead({ title, id, extra }: { title: string; id?: string; extra?: ReactNode }) {
  return (
    <div className="p-head">
      <h2 id={id}>{title}</h2>
      {extra}
    </div>
  );
}

/** "1 document", "3 documents". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function TruthChip({ label, inList }: { label: string | null; inList: boolean }) {
  if (!label) return null;
  return (
    <>
      <span className="chip label">{label}</span>
      {!inList && <span className="chip warn">no longer in the list</span>}
    </>
  );
}

export function formatBytes(n: number | null): string {
  if (n === null) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
