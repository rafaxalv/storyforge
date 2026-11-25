/**
 * The private library (E03): research folders and documents, the Character Bible and its
 * Continuity record, scenarios with spots, the colour script, and the Bilingual Lexicon.
 * Every row hangs off `book` (ON DELETE CASCADE). Free text is rich text (ProseMirror JSON,
 * library node set); only the parts other features address are separate columns.
 */
import { sql, type AnyColumn } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { RichDoc } from "@/shared/rich-text";
import { book } from "./books";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const bookRef = () =>
  uuid("book_id")
    .notNull()
    .references(() => book.id, { onDelete: "cascade" });
const lower = (c: AnyColumn) => sql`lower(${c})`;

/** Per-language strings, keyed by the book's language codes. */
export type LangMap = Record<string, string>;

export const RESEARCH_KINDS = ["md", "pdf", "image"] as const;
export type ResearchKind = (typeof RESEARCH_KINDS)[number];

export const researchFolder = pgTable(
  "research_folder",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    parentId: uuid("parent_id").references((): AnyPgColumn => researchFolder.id, {
      onDelete: "restrict",
    }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [
    uniqueIndex("research_folder_name_uq").on(
      t.bookId,
      sql`coalesce(${t.parentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      lower(t.name),
    ),
    index("research_folder_parent_idx").on(t.bookId, t.parentId),
  ],
);

export const researchDoc = pgTable(
  "research_doc",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    folderId: uuid("folder_id").references(() => researchFolder.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    kind: text("kind").$type<ResearchKind>().notNull(),
    body: jsonb("body").$type<RichDoc>(),
    version: integer("version").notNull().default(1),
    truthLabel: text("truth_label"),
    fileKey: text("file_key"),
    fileName: text("file_name"),
    contentType: text("content_type"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    /** Who uploaded (the book's owner), for the per-author quota and upload rate. */
    ownerId: text("owner_id").notNull(),
    position: integer("position").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("research_doc_folder_idx").on(t.bookId, t.folderId, t.position),
    index("research_doc_owner_idx").on(t.ownerId, t.createdAt),
    check("research_doc_kind_ck", sql`${t.kind} in ('md', 'pdf', 'image')`),
    check(
      "research_doc_content_ck",
      sql`(${t.kind} = 'md' and ${t.body} is not null and ${t.fileKey} is null)
        or (${t.kind} <> 'md' and ${t.fileKey} is not null and ${t.contentType} is not null and ${t.sizeBytes} is not null)`,
    ),
  ],
);

export const characterBible = pgTable("character_bible", {
  bookId: uuid("book_id")
    .primaryKey()
    .references(() => book.id, { onDelete: "cascade" }),
  intro: jsonb("intro").$type<RichDoc>().notNull(),
  version: integer("version").notNull().default(1),
});

export const characterGroup = pgTable(
  "character_group",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    title: text("title").notNull(),
    intro: jsonb("intro").$type<RichDoc>().notNull(),
    version: integer("version").notNull().default(1),
    position: integer("position").notNull(),
  },
  (t) => [index("character_group_book_idx").on(t.bookId, t.position)],
);

export const CHARACTER_KINDS = ["character", "group", "note"] as const;
export type CharacterKind = (typeof CHARACTER_KINDS)[number];

export interface StageName {
  stage: string;
  name: string;
}

export const character = pgTable(
  "character",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    groupId: uuid("group_id").references(() => characterGroup.id, { onDelete: "set null" }),
    kind: text("kind").$type<CharacterKind>().notNull(),
    name: text("name").notNull(),
    stageNames: jsonb("stage_names").$type<StageName[]>().notNull().default([]),
    speechVoiceCode: text("speech_voice_code"),
    chapterIds: uuid("chapter_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    body: jsonb("body").$type<RichDoc>().notNull(),
    version: integer("version").notNull().default(1),
    position: integer("position").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("character_group_idx").on(t.bookId, t.groupId, t.position),
    check("character_kind_ck", sql`${t.kind} in ('character', 'group', 'note')`),
  ],
);

export const CONTINUITY_CATEGORIES = [
  "character",
  "place",
  "object",
  "date",
  "money",
  "open-thread",
] as const;
export type ContinuityCategory = (typeof CONTINUITY_CATEGORIES)[number];

export const continuityFact = pgTable(
  "continuity_fact",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    category: text("category").$type<ContinuityCategory>().notNull(),
    text: text("text").notNull(),
    paragraphRefs: text("paragraph_refs")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    characterId: uuid("character_id").references(() => character.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("continuity_fact_book_idx").on(t.bookId, t.category, t.createdAt),
    index("continuity_fact_character_idx").on(t.characterId),
    check(
      "continuity_fact_category_ck",
      sql`${t.category} in ('character', 'place', 'object', 'date', 'money', 'open-thread')`,
    ),
  ],
);

export const SCENARIO_KINDS = ["base", "period"] as const;
export type ScenarioKind = (typeof SCENARIO_KINDS)[number];

export const scenario = pgTable(
  "scenario",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    key: text("key").notNull(),
    kind: text("kind").$type<ScenarioKind>().notNull(),
    baseId: uuid("base_id").references((): AnyPgColumn => scenario.id, { onDelete: "restrict" }),
    place: text("place").notNull(),
    period: text("period"),
    truthLine: text("truth_line").notNull().default(""),
    usedBy: text("used_by").notNull().default(""),
    body: jsonb("body").$type<RichDoc>().notNull(),
    traps: jsonb("traps").$type<RichDoc>().notNull(),
    established: jsonb("established").$type<RichDoc>().notNull(),
    version: integer("version").notNull().default(1),
    position: integer("position").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("scenario_key_uq").on(t.bookId, t.key),
    index("scenario_base_idx").on(t.bookId, t.baseId, t.position),
    check("scenario_kind_ck", sql`${t.kind} in ('base', 'period')`),
    check(
      "scenario_period_ck",
      sql`(${t.kind} = 'base' and ${t.baseId} is null) or (${t.kind} = 'period' and ${t.baseId} is not null)`,
    ),
  ],
);

export const scenarioSpot = pgTable(
  "scenario_spot",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scenarioId: uuid("scenario_id")
      .notNull()
      .references(() => scenario.id, { onDelete: "cascade" }),
    bookId: bookRef(),
    key: text("key").notNull(),
    body: jsonb("body").$type<RichDoc>().notNull(),
    position: integer("position").notNull(),
  },
  (t) => [uniqueIndex("scenario_spot_key_uq").on(t.scenarioId, t.key)],
);

export const colourScript = pgTable("colour_script", {
  bookId: uuid("book_id")
    .primaryKey()
    .references(() => book.id, { onDelete: "cascade" }),
  curve: jsonb("curve").$type<RichDoc>().notNull(),
  version: integer("version").notNull().default(1),
});

export const colourScriptRow = pgTable(
  "colour_script_row",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    scenarioId: uuid("scenario_id").references(() => scenario.id, { onDelete: "set null" }),
    label: text("label").notNull().default(""),
    chapters: text("chapters").notNull().default(""),
    dominant: text("dominant").notNull().default(""),
    accent: text("accent").notNull().default(""),
    light: text("light").notNull().default(""),
    air: text("air").notNull().default(""),
    feeling: text("feeling").notNull().default(""),
    note: text("note").notNull().default(""),
    position: integer("position").notNull(),
  },
  (t) => [index("colour_script_row_book_idx").on(t.bookId, t.position)],
);

export const LEXICON_KINDS = ["word", "saying"] as const;
export type LexiconKind = (typeof LEXICON_KINDS)[number];

export const lexiconEntry = pgTable(
  "lexicon_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    key: text("key").notNull(),
    kind: text("kind").$type<LexiconKind>().notNull(),
    word: text("word").notNull(),
    originLanguage: text("origin_language").notNull().default(""),
    terms: jsonb("terms").$type<LangMap>().notNull().default({}),
    notes: jsonb("notes").$type<LangMap>().notNull().default({}),
    usedBy: text("used_by").notNull().default(""),
    source: text("source").notNull().default(""),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lexicon_entry_key_uq").on(t.bookId, t.key),
    check("lexicon_entry_kind_ck", sql`${t.kind} in ('word', 'saying')`),
  ],
);
