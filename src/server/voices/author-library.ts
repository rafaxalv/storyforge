/**
 * The book's Author Library: reference authors with tags, 31 scores with reasons, a
 * portrait and a source. Deleting an entry unlinks it from every voice's working copy.
 */
import { asc, count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { DIMENSIONS } from "@/shared/framework";
import { VOICE_LIMITS, required, score, text, type VoiceContent } from "@/shared/voice";
import type { Actor } from "../auth/actor";
import {
  BookValidationError,
  childIn,
  dbNow,
  isUniqueViolation,
  ownedBook,
  withBook,
} from "../books/core";
import { getDb } from "../db/client";
import { authorLibraryEntry, voice, type AuthorScore } from "../db/schema";
import { checkVoiceLimit, voicesLog, writeVoiceContent } from "./core";

const Score = z.strictObject({ score, reason: text(300) }).nullable();

export const AuthorFields = z.strictObject({
  name: required(120, "a name"),
  work: text(200),
  tags: z.strictObject({
    person: text(200),
    addressedTo: text(200),
    form: text(200),
    literacy: text(200),
  }),
  portrait: text(4_000),
  source: text(500),
  scores: z.array(Score).length(DIMENSIONS.length),
});
export type AuthorFields = z.infer<typeof AuthorFields>;

const DUPLICATE = "This book's Author Library already has an author with that name.";

export type AuthorRow = typeof authorLibraryEntry.$inferSelect;

export const scoredCount = (scores: readonly (AuthorScore | null)[]) =>
  scores.filter((s) => s !== null).length;

export async function listAuthors(actor: Actor, bookId: unknown) {
  const owned = await ownedBook(actor, bookId, "authors.list");
  const rows = await getDb()
    .select({
      id: authorLibraryEntry.id,
      name: authorLibraryEntry.name,
      work: authorLibraryEntry.work,
      scores: authorLibraryEntry.scores,
    })
    .from(authorLibraryEntry)
    .where(eq(authorLibraryEntry.bookId, owned.id))
    .orderBy(asc(sql`lower(${authorLibraryEntry.name})`));
  return rows.map((r) => ({ id: r.id, name: r.name, work: r.work, scored: scoredCount(r.scores) }));
}

export async function getAuthor(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
): Promise<AuthorRow> {
  const owned = await ownedBook(actor, bookId, "authors.get");
  return childIn(getDb(), authorLibraryEntry, owned.id, entryId);
}

export async function createAuthor(
  actor: Actor,
  bookId: unknown,
  input: unknown,
): Promise<{ id: string }> {
  const f = AuthorFields.parse(input);
  return withBook(actor, bookId, "authors.create", async (tx, owned) => {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(authorLibraryEntry)
      .where(eq(authorLibraryEntry.bookId, owned.id));
    checkVoiceLimit(
      n,
      VOICE_LIMITS.authorsPerBook,
      "authors",
      "authors in a book's Author Library",
    );
    try {
      const [row] = await tx
        .insert(authorLibraryEntry)
        .values({ bookId: owned.id, ...f })
        .returning({ id: authorLibraryEntry.id });
      if (!row) throw new Error("author insert returned nothing");
      voicesLog().info(
        {
          event: "author.entry.created",
          userId: actor.userId,
          bookId: owned.id,
          entryId: row.id,
          scored: scoredCount(f.scores),
        },
        "author created",
      );
      return row;
    } catch (err) {
      if (isUniqueViolation(err, "author_library_entry_name_uq"))
        throw new BookValidationError(DUPLICATE, "name");
      throw err;
    }
  });
}

export async function updateAuthor(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
  input: unknown,
): Promise<void> {
  const f = AuthorFields.parse(input);
  await withBook(actor, bookId, "authors.update", async (tx, owned) => {
    const row = await childIn(tx, authorLibraryEntry, owned.id, entryId);
    try {
      await tx
        .update(authorLibraryEntry)
        .set({ ...f, updatedAt: dbNow() })
        .where(eq(authorLibraryEntry.id, row.id));
    } catch (err) {
      if (isUniqueViolation(err, "author_library_entry_name_uq"))
        throw new BookValidationError(DUPLICATE, "name");
      throw err;
    }
    voicesLog().info(
      {
        event: "author.entry.updated",
        userId: actor.userId,
        bookId: owned.id,
        entryId: row.id,
        scored: scoredCount(f.scores),
      },
      "author updated",
    );
  });
}

/** Drops `authorId` from every reference list of a working copy; returns how many it cleared. */
function unlink(content: VoiceContent, authorId: string): number {
  let cleared = 0;
  const strip = (refs: { authorId: string | null }[]) => {
    for (const r of refs) {
      if (r.authorId === authorId) {
        r.authorId = null;
        cleared++;
      }
    }
  };
  strip(content.references);
  strip(content.texture.blend);
  for (const layer of Object.values(content.layers)) strip(layer.references);
  return cleared;
}

export async function deleteAuthor(actor: Actor, bookId: unknown, entryId: unknown): Promise<void> {
  await withBook(actor, bookId, "authors.delete", async (tx, owned) => {
    const row = await childIn(tx, authorLibraryEntry, owned.id, entryId);
    const voices = await tx.select().from(voice).where(eq(voice.bookId, owned.id));
    let linksCleared = 0;
    for (const v of voices) {
      const n = unlink(v.content, row.id);
      if (n === 0) continue;
      linksCleared += n;
      await writeVoiceContent(tx, v, v.content);
    }
    await tx.delete(authorLibraryEntry).where(eq(authorLibraryEntry.id, row.id));
    voicesLog().info(
      {
        event: "author.entry.deleted",
        userId: actor.userId,
        bookId: owned.id,
        entryId: row.id,
        linksCleared,
      },
      "author deleted",
    );
  });
}
