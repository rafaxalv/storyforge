/**
 * The Character Bible: an intro, groups (stages) and entries (characters, group entries
 * for minor characters, notes such as Themes).
 */
import { and, asc, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import {
  CharacterKind,
  CharacterName,
  GroupTitle,
  LIBRARY_LIMITS,
  MAX_CHARS,
  OptionalVoiceCode,
  StageNames,
} from "@/shared/library";
import { MoveDirection, moveWithin } from "@/shared/books";
import { emptyDoc, parseRichText, textLength, type RichDoc } from "@/shared/rich-text";
import type { Actor } from "../auth/actor";
import {
  BookValidationError,
  Conflict,
  Version,
  checkLimit,
  childIn,
  dbNow,
  ownedBook,
  withBook,
  writeOrder,
  type Db,
} from "../books/core";
import { getDb } from "../db/client";
import {
  chapter,
  character,
  characterBible,
  characterGroup,
  type CharacterKind as Kind,
  type StageName,
} from "../db/schema";
import { libraryLog } from "./log";

const parseBody = (body: unknown, max: number) =>
  parseRichText(body, { maxChars: max, nodes: "library" });

// ------------------------------------------------------------------ Bible intro

export async function getBibleIntro(
  actor: Actor,
  bookId: unknown,
): Promise<{ body: RichDoc; version: number }> {
  const owned = await ownedBook(actor, bookId, "library.bible.get");
  const [row] = await getDb()
    .select({ body: characterBible.intro, version: characterBible.version })
    .from(characterBible)
    .where(eq(characterBible.bookId, owned.id));
  // No row yet: an empty intro at version 0 (the first save creates the row).
  return row ?? { body: emptyDoc(), version: 0 };
}

/** Versioned save of the Bible intro; version 0 creates it. */
export async function saveBibleIntro(
  actor: Actor,
  bookId: unknown,
  body: unknown,
  version: unknown,
): Promise<{ version: number }> {
  const expected = z.literal(0).or(Version).parse(version);
  const doc = parseBody(body, MAX_CHARS.bibleIntro);
  return withBook(actor, bookId, "library.bible.save", async (tx, owned) => {
    const rows =
      expected === 0
        ? await tx
            .insert(characterBible)
            .values({ bookId: owned.id, intro: doc })
            .onConflictDoNothing()
            .returning({ version: characterBible.version })
        : await tx
            .update(characterBible)
            .set({ intro: doc, version: sql`${characterBible.version} + 1` })
            .where(and(eq(characterBible.bookId, owned.id), eq(characterBible.version, expected)))
            .returning({ version: characterBible.version });
    const [row] = rows;
    if (!row) throw new Conflict("bible");
    libraryLog().info(
      {
        event: "character.bible.saved",
        userId: actor.userId,
        bookId: owned.id,
        version: row.version,
      },
      "bible intro saved",
    );
    return row;
  });
}

// ------------------------------------------------------------------ groups

const groupIds = async (db: Db, bookId: string) =>
  (
    await db
      .select({ id: characterGroup.id })
      .from(characterGroup)
      .where(eq(characterGroup.bookId, bookId))
      .orderBy(asc(characterGroup.position))
  ).map((r) => r.id);

export async function createGroup(
  actor: Actor,
  bookId: unknown,
  title: unknown,
): Promise<{ id: string }> {
  const clean = GroupTitle.parse(title);
  return withBook(actor, bookId, "library.group.create", async (tx, owned) => {
    const ids = await groupIds(tx, owned.id);
    checkLimit(ids.length, LIBRARY_LIMITS.characterGroups, "character-groups", "character groups");
    const [row] = await tx
      .insert(characterGroup)
      .values({ bookId: owned.id, title: clean, intro: emptyDoc(), position: ids.length })
      .returning({ id: characterGroup.id });
    if (!row) throw new Error("group insert returned nothing");
    libraryLog().info(
      { event: "character.group.created", userId: actor.userId, bookId: owned.id, groupId: row.id },
      "group created",
    );
    return row;
  });
}

export async function updateGroup(
  actor: Actor,
  bookId: unknown,
  groupId: unknown,
  input: { title?: unknown; intro?: unknown },
): Promise<void> {
  await withBook(actor, bookId, "library.group.update", async (tx, owned) => {
    const g = await childIn(tx, characterGroup, owned.id, groupId);
    const set: Partial<typeof characterGroup.$inferInsert> = {};
    if (input.title !== undefined) set.title = GroupTitle.parse(input.title);
    if (input.intro !== undefined) set.intro = parseBody(input.intro, MAX_CHARS.groupIntro);
    await tx.update(characterGroup).set(set).where(eq(characterGroup.id, g.id));
    libraryLog().info(
      { event: "character.group.updated", userId: actor.userId, bookId: owned.id, groupId: g.id },
      "group updated",
    );
  });
}

export async function moveGroup(
  actor: Actor,
  bookId: unknown,
  groupId: unknown,
  direction: unknown,
): Promise<void> {
  const dir = MoveDirection.parse(direction);
  await withBook(actor, bookId, "library.group.move", async (tx, owned, ctx) => {
    const g = await childIn(tx, characterGroup, owned.id, groupId);
    const order = moveWithin(await groupIds(tx, owned.id), g.id, dir);
    if (!order) return ctx.unchanged();
    await writeOrder(tx, characterGroup, order);
  });
}

/** Deletes a group; its entries move to "No group" (at the end). */
export async function deleteGroup(actor: Actor, bookId: unknown, groupId: unknown): Promise<void> {
  await withBook(actor, bookId, "library.group.delete", async (tx, owned) => {
    const g = await childIn(tx, characterGroup, owned.id, groupId);
    const moving = await entryIds(tx, owned.id, g.id);
    const ungrouped = await entryIds(tx, owned.id, null);
    await tx.update(character).set({ groupId: null }).where(eq(character.groupId, g.id));
    await writeOrder(tx, character, [...ungrouped, ...moving]);
    await tx.delete(characterGroup).where(eq(characterGroup.id, g.id));
    await writeOrder(tx, characterGroup, await groupIds(tx, owned.id));
    libraryLog().info(
      {
        event: "character.group.deleted",
        userId: actor.userId,
        bookId: owned.id,
        groupId: g.id,
        movedEntries: moving.length,
      },
      "group deleted",
    );
  });
}

// ------------------------------------------------------------------ entries

const entryIds = async (db: Db, bookId: string, groupId: string | null) =>
  (
    await db
      .select({ id: character.id })
      .from(character)
      .where(
        and(
          eq(character.bookId, bookId),
          groupId ? eq(character.groupId, groupId) : isNull(character.groupId),
        ),
      )
      .orderBy(asc(character.position))
  ).map((r) => r.id);

async function groupOrNone(db: Db, bookId: string, groupId: unknown): Promise<string | null> {
  if (groupId === "" || groupId === null || groupId === undefined) return null;
  return (await childIn(db, characterGroup, bookId, groupId)).id;
}

/** Chapter pointers: unique ids of chapters of this book (removed ones are allowed). */
async function chapterPointers(db: Db, bookId: string, input: unknown): Promise<string[]> {
  if (input === undefined || input === null || input === "") return [];
  const list = Array.isArray(input) ? input : [input];
  const ids = [...new Set(list.filter((v): v is string => typeof v === "string" && v !== ""))];
  if (ids.length === 0) return [];
  if (ids.length > 200) throw new BookValidationError("Too many chapter pointers.", "chapters");
  const found = await db
    .select({ id: chapter.id })
    .from(chapter)
    .where(
      and(
        eq(chapter.bookId, bookId),
        inArray(
          chapter.id,
          ids.filter((i) => /^[0-9a-f-]{36}$/i.test(i)),
        ),
      ),
    );
  if (found.length !== ids.length)
    throw new BookValidationError("Pick chapters of this book.", "chapters");
  return ids;
}

export interface EntryInput {
  kind?: unknown;
  name?: unknown;
  groupId?: unknown;
  stageNames?: unknown;
  speechVoiceCode?: unknown;
  chapterIds?: unknown;
}

export async function createEntry(
  actor: Actor,
  bookId: unknown,
  input: EntryInput,
): Promise<{ id: string }> {
  const kind = CharacterKind.parse(input.kind ?? "character");
  const name = CharacterName.parse(input.name);
  return withBook(actor, bookId, "library.character.create", async (tx, owned) => {
    const groupId = await groupOrNone(tx, owned.id, input.groupId);
    const [n] = await tx
      .select({ n: count() })
      .from(character)
      .where(eq(character.bookId, owned.id));
    checkLimit(n?.n ?? 0, LIBRARY_LIMITS.characters, "characters", "Character Bible entries");
    const position = (await entryIds(tx, owned.id, groupId)).length;
    const [row] = await tx
      .insert(character)
      .values({
        bookId: owned.id,
        groupId,
        kind,
        name,
        stageNames: StageNames.parse(input.stageNames ?? []),
        speechVoiceCode: OptionalVoiceCode.parse(input.speechVoiceCode ?? null),
        chapterIds: await chapterPointers(tx, owned.id, input.chapterIds),
        body: emptyDoc(),
        position,
      })
      .returning({ id: character.id });
    if (!row) throw new Error("character insert returned nothing");
    libraryLog().info(
      {
        event: "character.created",
        userId: actor.userId,
        bookId: owned.id,
        characterId: row.id,
        kind,
      },
      "entry created",
    );
    return row;
  });
}

/** Updates the entry's fields (not its body); moving to another group appends it there. */
export async function updateEntry(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
  input: EntryInput,
): Promise<void> {
  await withBook(actor, bookId, "library.character.update", async (tx, owned) => {
    const e = await childIn(tx, character, owned.id, entryId);
    const set: Partial<typeof character.$inferInsert> = {};
    if (input.kind !== undefined) set.kind = CharacterKind.parse(input.kind);
    if (input.name !== undefined) set.name = CharacterName.parse(input.name);
    if (input.stageNames !== undefined) set.stageNames = StageNames.parse(input.stageNames);
    if (input.speechVoiceCode !== undefined)
      set.speechVoiceCode = OptionalVoiceCode.parse(input.speechVoiceCode);
    if (input.chapterIds !== undefined)
      set.chapterIds = await chapterPointers(tx, owned.id, input.chapterIds);
    if (input.groupId !== undefined) {
      const groupId = await groupOrNone(tx, owned.id, input.groupId);
      if (groupId !== e.groupId) {
        set.groupId = groupId;
        set.position = (await entryIds(tx, owned.id, groupId)).length;
      }
    }
    await tx
      .update(character)
      .set({ ...set, updatedAt: dbNow() })
      .where(eq(character.id, e.id));
    if (set.groupId !== undefined)
      await writeOrder(tx, character, await entryIds(tx, owned.id, e.groupId));
    libraryLog().info(
      {
        event: "character.updated",
        userId: actor.userId,
        bookId: owned.id,
        characterId: e.id,
        fields: Object.keys(set),
      },
      "entry updated",
    );
  });
}

export async function saveEntryBody(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
  body: unknown,
  version: unknown,
): Promise<{ version: number }> {
  const expected = Version.parse(version);
  const doc = parseBody(body, MAX_CHARS.characterBody);
  const owned = await ownedBook(actor, bookId, "library.character.save");
  const e = await childIn(getDb(), character, owned.id, entryId);
  const [row] = await getDb()
    .update(character)
    .set({ body: doc, version: sql`${character.version} + 1`, updatedAt: dbNow() })
    .where(and(eq(character.id, e.id), eq(character.version, expected)))
    .returning({ version: character.version });
  if (!row) {
    libraryLog().warn(
      {
        event: "library.conflict",
        userId: actor.userId,
        bookId: owned.id,
        target: "character",
        characterId: e.id,
      },
      "entry changed elsewhere",
    );
    throw new Conflict("character");
  }
  libraryLog().info(
    {
      event: "character.saved",
      userId: actor.userId,
      bookId: owned.id,
      characterId: e.id,
      version: row.version,
      chars: textLength(doc),
    },
    "entry saved",
  );
  return row;
}

export async function moveEntry(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
  direction: unknown,
): Promise<void> {
  const dir = MoveDirection.parse(direction);
  await withBook(actor, bookId, "library.character.move", async (tx, owned, ctx) => {
    const e = await childIn(tx, character, owned.id, entryId);
    const order = moveWithin(await entryIds(tx, owned.id, e.groupId), e.id, dir);
    if (!order) return ctx.unchanged();
    await writeOrder(tx, character, order);
    libraryLog().info(
      { event: "character.moved", userId: actor.userId, bookId: owned.id, characterId: e.id },
      "entry moved",
    );
  });
}

export async function deleteEntry(actor: Actor, bookId: unknown, entryId: unknown): Promise<void> {
  await withBook(actor, bookId, "library.character.delete", async (tx, owned) => {
    const e = await childIn(tx, character, owned.id, entryId);
    await tx.delete(character).where(eq(character.id, e.id));
    await writeOrder(tx, character, await entryIds(tx, owned.id, e.groupId));
    libraryLog().info(
      {
        event: "character.deleted",
        userId: actor.userId,
        bookId: owned.id,
        characterId: e.id,
        kind: e.kind,
      },
      "entry deleted",
    );
  });
}

// ------------------------------------------------------------------ reading

export interface EntryListItem {
  id: string;
  groupId: string | null;
  kind: Kind;
  name: string;
  speechVoiceCode: string | null;
}

export interface BibleIndex {
  groups: { id: string; title: string }[];
  entries: EntryListItem[];
}

/** Groups and entries in order, for the panel. */
export async function getBibleIndex(actor: Actor, bookId: unknown): Promise<BibleIndex> {
  const owned = await ownedBook(actor, bookId, "library.bible.index");
  const db = getDb();
  const [groups, entries] = await Promise.all([
    db
      .select({ id: characterGroup.id, title: characterGroup.title })
      .from(characterGroup)
      .where(eq(characterGroup.bookId, owned.id))
      .orderBy(asc(characterGroup.position)),
    db
      .select({
        id: character.id,
        groupId: character.groupId,
        kind: character.kind,
        name: character.name,
        speechVoiceCode: character.speechVoiceCode,
      })
      .from(character)
      .where(eq(character.bookId, owned.id))
      .orderBy(asc(character.position)),
  ]);
  return { groups, entries };
}

export interface EntryView {
  id: string;
  groupId: string | null;
  kind: Kind;
  name: string;
  stageNames: StageName[];
  speechVoiceCode: string | null;
  chapters: { id: string; code: string; removed: boolean }[];
  body: RichDoc;
  version: number;
}

export async function getEntry(
  actor: Actor,
  bookId: unknown,
  entryId: unknown,
): Promise<EntryView> {
  const owned = await ownedBook(actor, bookId, "library.character.get");
  const db = getDb();
  const e = await childIn(db, character, owned.id, entryId);
  const chapters =
    e.chapterIds.length === 0
      ? []
      : await db
          .select({ id: chapter.id, code: chapter.code, removedAt: chapter.removedAt })
          .from(chapter)
          .where(and(eq(chapter.bookId, owned.id), inArray(chapter.id, e.chapterIds)));
  const byId = new Map(chapters.map((c) => [c.id, c]));
  return {
    id: e.id,
    groupId: e.groupId,
    kind: e.kind,
    name: e.name,
    stageNames: e.stageNames,
    speechVoiceCode: e.speechVoiceCode,
    chapters: e.chapterIds
      .map((id) => byId.get(id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({ id: c.id, code: c.code, removed: c.removedAt !== null })),
    body: e.body,
    version: e.version,
  };
}

export async function getGroup(
  actor: Actor,
  bookId: unknown,
  groupId: unknown,
): Promise<{ id: string; title: string; intro: RichDoc }> {
  const owned = await ownedBook(actor, bookId, "library.group.get");
  const g = await childIn(getDb(), characterGroup, owned.id, groupId);
  return { id: g.id, title: g.title, intro: g.intro };
}
