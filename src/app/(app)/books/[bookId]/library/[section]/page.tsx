import { notFound } from "next/navigation";
import { LIBRARY_SECTIONS, type LibrarySection } from "@/shared/library";
import { bookHeader, loadOr404 } from "../../../book-data";
import { CharactersSection } from "../../../_library/characters";
import { ContinuitySection } from "../../../_library/continuity";
import { LexiconSection } from "../../../_library/lexicon";
import { ResearchSection } from "../../../_library/research";
import { ColourScriptSection, ScenariosSection } from "../../../_library/scenarios";

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const label = LIBRARY_SECTIONS.find((s) => s.id === section)?.label ?? "Library";
  return { title: `${label} · Library · storyforge` };
}

/**
 * The Library tab: `/books/<id>/library/<section>?sel=<item>`. Each section renders its
 * own panel (list and forms) and main column; see `_library/`.
 */
export default async function LibrarySectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string; section: string }>;
  searchParams: Promise<Search>;
}) {
  const { bookId, section } = await params;
  if (!LIBRARY_SECTIONS.some((s) => s.id === section)) notFound();
  const q = await searchParams;
  const sel = one(q.sel);
  const id = section as LibrarySection;
  switch (id) {
    case "research":
      return loadOr404((actor) => ResearchSection({ actor, bookId, sel }));
    case "characters":
      return loadOr404((actor) => CharactersSection({ actor, bookId, sel }));
    case "continuity":
      return loadOr404((actor) =>
        ContinuitySection({
          actor,
          bookId,
          sel,
          category: one(q.category),
          characterId: one(q.character),
        }),
      );
    case "scenarios":
      return loadOr404((actor) => ScenariosSection({ actor, bookId, sel, part: one(q.part) }));
    case "colour-script":
      return loadOr404((actor) => ColourScriptSection({ actor, bookId, sel }));
    case "lexicon": {
      const book = await bookHeader(bookId);
      return loadOr404((actor) =>
        LexiconSection({ actor, bookId, sel, q: one(q.q), languages: book.languages }),
      );
    }
  }
}
