/** The Continuity record: facts the book's text has established, tied to paragraph ids. */
import { and, asc, count, eq } from "drizzle-orm";
import { ContinuityCategory, FactText, LIBRARY_LIMITS, ParagraphRefs } from "@/shared/library";
import type { Actor } from "../auth/actor";
import { checkLimit, childIn, dbNow, ownedBook, withBook, type Db } from "../books/core";
import { getDb } from "../db/client";
import { character, continuityFact, type ContinuityCategory as Category } from "../db/schema";
import { libraryLog } from "./log";

export interface FactInput {
  category?: unknown;
  text?: unknown;
  paragraphRefs?: unknown;
  characterId?: unknown;
}

async function characterOrNone(db: Db, bookId: string, id: unknown): Promise<string | null> {
  if (id === "" || id === null || id === undefined) return null;
  return (await childIn(db, character, bookId, id)).id;
}

export async function createFact(
  actor: Actor,
  bookId: unknown,
  input: FactInput,
): Promise<{ id: string }> {
  const category = ContinuityCategory.parse(input.category);
  const text = FactText.parse(input.text);
  const refs = ParagraphRefs.parse(input.paragraphRefs ?? []);
  return withBook(actor, bookId, "library.fact.create", async (tx, owned) => {
    const characterId = await characterOrNone(tx, owned.id, input.characterId);
    const [n] = await tx
      .select({ n: count() })
      .from(continuityFact)
      .where(eq(continuityFact.bookId, owned.id));
    checkLimit(n?.n ?? 0, LIBRARY_LIMITS.facts, "facts", "continuity facts");
    const [row] = await tx
      .insert(continuityFact)
      .values({ bookId: owned.id, category, text, paragraphRefs: [...new Set(refs)], characterId })
      .returning({ id: continuityFact.id });
    if (!row) throw new Error("fact insert returned nothing");
    libraryLog().info(
      {
        event: "continuity.fact.created",
        userId: actor.userId,
        bookId: owned.id,
        factId: row.id,
        category,
        refs: refs.length,
      },
      "fact created",
    );
    return row;
  });
}

export async function updateFact(
  actor: Actor,
  bookId: unknown,
  factId: unknown,
  input: FactInput,
): Promise<void> {
  await withBook(actor, bookId, "library.fact.update", async (tx, owned) => {
    const f = await childIn(tx, continuityFact, owned.id, factId);
    const set: Partial<typeof continuityFact.$inferInsert> = {};
    if (input.category !== undefined) set.category = ContinuityCategory.parse(input.category);
    if (input.text !== undefined) set.text = FactText.parse(input.text);
    if (input.paragraphRefs !== undefined)
      set.paragraphRefs = [...new Set(ParagraphRefs.parse(input.paragraphRefs))];
    if (input.characterId !== undefined)
      set.characterId = await characterOrNone(tx, owned.id, input.characterId);
    await tx
      .update(continuityFact)
      .set({ ...set, updatedAt: dbNow() })
      .where(eq(continuityFact.id, f.id));
    libraryLog().info(
      {
        event: "continuity.fact.updated",
        userId: actor.userId,
        bookId: owned.id,
        factId: f.id,
        category: set.category ?? f.category,
        refs: (set.paragraphRefs ?? f.paragraphRefs).length,
      },
      "fact updated",
    );
  });
}

export async function deleteFact(actor: Actor, bookId: unknown, factId: unknown): Promise<void> {
  await withBook(actor, bookId, "library.fact.delete", async (tx, owned) => {
    const f = await childIn(tx, continuityFact, owned.id, factId);
    await tx.delete(continuityFact).where(eq(continuityFact.id, f.id));
    libraryLog().info(
      { event: "continuity.fact.deleted", userId: actor.userId, bookId: owned.id, factId: f.id },
      "fact deleted",
    );
  });
}

export interface FactView {
  id: string;
  category: Category;
  text: string;
  paragraphRefs: string[];
  characterId: string | null;
  characterName: string | null;
}

/** Facts in category order, oldest first, optionally only one category or one character. */
export async function listFacts(
  actor: Actor,
  bookId: unknown,
  filter: { category?: unknown; characterId?: unknown } = {},
): Promise<FactView[]> {
  const owned = await ownedBook(actor, bookId, "library.fact.list");
  const db = getDb();
  const category =
    filter.category === undefined || filter.category === ""
      ? undefined
      : ContinuityCategory.parse(filter.category);
  const characterId = await characterOrNone(db, owned.id, filter.characterId);
  const rows = await db
    .select({
      id: continuityFact.id,
      category: continuityFact.category,
      text: continuityFact.text,
      paragraphRefs: continuityFact.paragraphRefs,
      characterId: continuityFact.characterId,
      characterName: character.name,
    })
    .from(continuityFact)
    .leftJoin(character, eq(character.id, continuityFact.characterId))
    .where(
      and(
        eq(continuityFact.bookId, owned.id),
        category ? eq(continuityFact.category, category) : undefined,
        characterId ? eq(continuityFact.characterId, characterId) : undefined,
      ),
    )
    .orderBy(asc(continuityFact.createdAt), asc(continuityFact.id));
  const order = ContinuityCategory.options;
  // A stable sort keeps the oldest-first order within each category.
  return rows.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
}
