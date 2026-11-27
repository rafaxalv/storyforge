import { notFound } from "next/navigation";
import { loadOr404 } from "../../../book-data";
import { AuthorsSection } from "../../../_styles/authors";
import { STYLES_SECTIONS } from "../../../_styles/shell";
import { VoicesSection } from "../../../_styles/voices";

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const label = STYLES_SECTIONS.find((s) => s.id === section)?.label ?? "Writing styles";
  return { title: `${label} · Writing styles · storyforge` };
}

/**
 * The Writing styles tab: `/books/<id>/styles/voices?sel=<voice>&part=<part>` and
 * `/books/<id>/styles/authors?sel=<entry>`; see `_styles/`.
 */
export default async function StylesSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string; section: string }>;
  searchParams: Promise<Search>;
}) {
  const { bookId, section } = await params;
  const q = await searchParams;
  const sel = one(q.sel);
  if (section === "voices") {
    return loadOr404((actor) => VoicesSection({ actor, bookId, sel, part: one(q.part) }));
  }
  if (section === "authors") return loadOr404((actor) => AuthorsSection({ actor, bookId, sel }));
  notFound();
}
