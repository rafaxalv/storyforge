/** The Bilingual Lexicon: words and sayings with a term and a reader note per book language. */
import { and, asc, count, eq, ilike, or, sql } from "drizzle-orm";
import { LIBRARY_LIMITS, LexiconFields, NOTE_MAX, TERM_MAX, cleanLangMap } from "@/shared/library";
import type { Actor } from "../auth/actor";
import {
  BookValidationError,
  checkLimit,
  childIn,
  dbNow,
  isUniqueViolation,
  languagesOf,
  ownedBook,
  withBook,
  type Db,
} from "../books/core";
import { getDb } from "../db/client";
import { lexiconEntry, type LexiconKind } from "../db/schema";
import { libraryLog } from "./log";

const DUPLICATE_KEY = "This book's lexicon already has that key.";

async function langMaps(db: Db, bookId: string, terms: unknown, notes: unknown) {
  const codes = (await languagesOf(db, bookId)).map((l) => l.code);
  const t = cleanLangMap(terms, codes, TERM_MAX);
  if (!t.ok) throw new BookValidationError(t.error, "terms");
  const n = cleanLangMap(notes, codes, NOTE_MAX);
  if (!n.ok) throw new BookValidationError(n.error, "notes");
  return { terms: t.map, notes: n.map };
}

export interface LexiconInput {
  key?: unknown;
  kind?: unknown;
  word?: unknown;
  originLanguage?: unknown;
  usedBy?: unknown;
  source?: unknown;
  terms?: unknown;
  notes?: unknown;
}

const fields = (input: LexiconInput) =>
  LexiconFields.parse({
    key: input.key,
    kind: input.kind ?? "word",
    word: input.word,
    originLanguage: input.originLanguage ?? "",
    usedBy: input.usedBy ?? "",
    source: input.source ?? "",
  });

export async function createLexiconEntry(
  actor: Actor,
  bookId: unknown,
  input: LexiconInput,
): Promise<{ id: string }> {
  const f = fields(input);
  return withBook(actor, bookId, "library.lexicon.create", async (tx, owned) => {
    const maps = await langMaps(tx, owned.id, input.terms, input.notes);
    const [n] = await tx
      .select({ n: count() })
      .from(lexiconEntry)
      .where(eq(lexiconEntry.bookId, owned.id));
    checkLimit(n?.n ?? 0, LIBRARY_LIMITS.lexicon, "lexicon", "lexicon entries");
    try {
      const [row] = await tx
        .insert(lexiconEntry)
        .values({ bookId: owned.id, ...f, ...maps })
        .returning({ id: lexiconEntry.id });
      if (!row) throw new Error("lexicon insert returned nothing");
      libraryLog().info(
        {
          event: "lexicon.entry.created",
          userId: actor.userId,
          bookId: owned.id,
          entryId: row.id,
          kind: f.kind,
        },
        "lexicon entry created",
      );
      return row;
    } catch (err) {
      if (isUniqueViolation(err, "lexicon_entry_key_uq"))
        throw new BookValidationError(DUPLICATE_KEY, "key");
      throw err;
    }
  });
}

export async function updateLexiconEntry(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
  input: LexiconInput,
): Promise<void> {
  const f = fields(input);
  await withBook(actor, bookId, "library.lexicon.update", async (tx, owned) => {
    const e = await childIn(tx, lexiconEntry, owned.id, entryId);
    const maps = await langMaps(tx, owned.id, input.terms, input.notes);
    try {
      await tx
        .update(lexiconEntry)
        .set({ ...f, ...maps, updatedAt: dbNow() })
        .where(eq(lexiconEntry.id, e.id));
    } catch (err) {
      if (isUniqueViolation(err, "lexicon_entry_key_uq"))
        throw new BookValidationError(DUPLICATE_KEY, "key");
      throw err;
    }
    libraryLog().info(
      {
        event: "lexicon.entry.updated",
        userId: actor.userId,
        bookId: owned.id,
        entryId: e.id,
        kind: f.kind,
      },
      "lexicon entry updated",
    );
  });
}

export async function deleteLexiconEntry(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
): Promise<void> {
  await withBook(actor, bookId, "library.lexicon.delete", async (tx, owned) => {
    const e = await childIn(tx, lexiconEntry, owned.id, entryId);
    await tx.delete(lexiconEntry).where(eq(lexiconEntry.id, e.id));
    libraryLog().info(
      { event: "lexicon.entry.deleted", userId: actor.userId, bookId: owned.id, entryId: e.id },
      "lexicon entry deleted",
    );
  });
}

export interface LexiconRow {
  id: string;
  key: string;
  kind: LexiconKind;
  word: string;
  originLanguage: string;
  terms: Record<string, string>;
  notes: Record<string, string>;
  usedBy: string;
  source: string;
}

/** Entries sorted by key, optionally filtered by a search over keys and words. */
export async function listLexicon(
  actor: Actor,
  bookId: unknown,
  search?: unknown,
): Promise<LexiconRow[]> {
  const owned = await ownedBook(actor, bookId, "library.lexicon.list");
  const q = typeof search === "string" ? search.trim().slice(0, 100) : "";
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return getDb()
    .select({
      id: lexiconEntry.id,
      key: lexiconEntry.key,
      kind: lexiconEntry.kind,
      word: lexiconEntry.word,
      originLanguage: lexiconEntry.originLanguage,
      terms: lexiconEntry.terms,
      notes: lexiconEntry.notes,
      usedBy: lexiconEntry.usedBy,
      source: lexiconEntry.source,
    })
    .from(lexiconEntry)
    .where(
      and(
        eq(lexiconEntry.bookId, owned.id),
        q ? or(ilike(lexiconEntry.key, pattern), ilike(lexiconEntry.word, pattern)) : undefined,
      ),
    )
    .orderBy(asc(lexiconEntry.key));
}

export type LexiconLookup =
  | { found: true; entryId: string; word: string; note: string }
  | { found: false; reason: "no-entry" | "no-note" };

/** The footnote note for `key` in a book language (drafts use it from E06). */
export async function lexiconNote(
  actor: Actor,
  bookId: unknown,
  key: unknown,
  languageCode: unknown,
): Promise<LexiconLookup> {
  const owned = await ownedBook(actor, bookId, "library.lexicon.note");
  if (typeof key !== "string" || typeof languageCode !== "string")
    return { found: false, reason: "no-entry" };
  const [e] = await getDb()
    .select({ id: lexiconEntry.id, word: lexiconEntry.word, notes: lexiconEntry.notes })
    .from(lexiconEntry)
    .where(and(eq(lexiconEntry.bookId, owned.id), eq(lexiconEntry.key, key.trim())));
  if (!e) return { found: false, reason: "no-entry" };
  const note = e.notes[languageCode];
  if (!note) return { found: false, reason: "no-note" };
  return { found: true, entryId: e.id, word: e.word, note };
}

/** Removing a book language: strip its terms and notes (runs in the language-removal transaction). */
export async function stripLexiconLanguage(tx: Db, bookId: string, code: string): Promise<number> {
  const rows = await tx
    .update(lexiconEntry)
    .set({
      terms: sql`${lexiconEntry.terms} - ${code}::text`,
      notes: sql`${lexiconEntry.notes} - ${code}::text`,
    })
    .where(
      and(
        eq(lexiconEntry.bookId, bookId),
        or(
          sql`jsonb_exists(${lexiconEntry.terms}, ${code}::text)`,
          sql`jsonb_exists(${lexiconEntry.notes}, ${code}::text)`,
        ),
      ),
    )
    .returning({ id: lexiconEntry.id });
  return rows.length;
}
