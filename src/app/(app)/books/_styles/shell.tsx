import Link from "next/link";
import type { ReactNode } from "react";

export const STYLES_SECTIONS = [
  { id: "voices", label: "Voices" },
  { id: "authors", label: "Author Library" },
] as const;
export type StylesSection = (typeof STYLES_SECTIONS)[number]["id"];

/** href of a Writing styles section, with `?sel=` and `&part=`. */
export function stylesHref(
  bookId: string,
  section: StylesSection,
  query: Record<string, string | undefined> = {},
): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v) q.set(k, v);
  const s = q.toString();
  return `/books/${bookId}/styles/${section}${s ? `?${s}` : ""}`;
}

function SectionNav({
  bookId,
  section,
  className,
}: {
  bookId: string;
  section: StylesSection;
  className: string;
}) {
  return (
    <nav className={className} aria-label="Writing styles sections">
      {STYLES_SECTIONS.map((s) => (
        <Link
          key={s.id}
          href={stylesHref(bookId, s.id)}
          aria-current={s.id === section ? "page" : undefined}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The Writing styles tab, laid out like the Manuscript Desk's: the left panel switches
 * between Voices and the Author Library and lists the section's items (with the selected
 * voice's Stage 1 fields); the main column shows the selected item.
 */
export function StylesShell({
  bookId,
  section,
  panel,
  children,
}: {
  bookId: string;
  section: StylesSection;
  panel: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="desk">
      <aside className="panel" aria-label="Writing styles">
        <SectionNav bookId={bookId} section={section} className="seg" />
        {panel}
      </aside>
      <main className="main">
        <div className="page">
          <SectionNav bookId={bookId} section={section} className="seg seg-narrow" />
          {children}
        </div>
      </main>
    </div>
  );
}
