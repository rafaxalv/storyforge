/**
 * Voices and chapter writing styles (E04): voices with their working copy (jsonb, parsed by
 * `VoiceContent` in src/shared/voice.ts on every write), immutable numbered versions, each
 * chapter's voice in use and per-voice settings, and the book's Author Library.
 * Every row hangs off `book` (ON DELETE CASCADE).
 */
import { sql, type AnyColumn } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { VoiceType } from "@/shared/id-scheme";
import type {
  SettingStatus,
  TextureOverride,
  Tuning,
  VoiceContent,
  VoiceSnapshot,
  VoiceStatus,
} from "@/shared/voice";
import { book, chapter } from "./books";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const bookRef = () =>
  uuid("book_id")
    .notNull()
    .references(() => book.id, { onDelete: "cascade" });
const lower = (c: AnyColumn) => sql`lower(${c})`;

export const voice = pgTable(
  "voice",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    /** The cowriter id (`NARR-KING`); never changes after creation. */
    code: text("code").notNull(),
    type: text("type").$type<VoiceType>().notNull(),
    name: text("name").notNull(),
    status: text("status").$type<VoiceStatus>().notNull().default("draft"),
    /** The working copy. */
    content: jsonb("content").$type<VoiceContent>().notNull(),
    /** sha256 of the canonical name + status + content; "changed since" compares it. */
    contentHash: text("content_hash").notNull(),
    /** Edit counter for stale-write detection. */
    version: integer("version").notNull().default(1),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("voice_code_uq").on(t.bookId, t.code),
    check(
      "voice_type_ck",
      sql`${t.type} in ('narrator', 'author', 'base-voice', 'base-speech', 'character-speech', 'document')`,
    ),
    check("voice_status_ck", sql`${t.status} in ('draft', 'active', 'retired')`),
  ],
);

export const voiceVersion = pgTable(
  "voice_version",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    voiceId: uuid("voice_id")
      .notNull()
      .references(() => voice.id, { onDelete: "cascade" }),
    bookId: bookRef(),
    major: integer("major").notNull(),
    minor: integer("minor").notNull(),
    changeLog: text("change_log").notNull(),
    snapshot: jsonb("snapshot").$type<VoiceSnapshot>().notNull(),
    contentHash: text("content_hash").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("voice_version_number_uq").on(t.voiceId, t.major, t.minor),
    index("voice_version_book_idx").on(t.bookId),
  ],
);

export const chapterStyle = pgTable(
  "chapter_style",
  {
    chapterId: uuid("chapter_id")
      .primaryKey()
      .references(() => chapter.id, { onDelete: "cascade" }),
    bookId: bookRef(),
    /** The voice in use; a voice in use cannot be deleted (NO ACTION, checked at statement end, so a book delete still cascades). */
    voiceId: uuid("voice_id").references(() => voice.id, { onDelete: "no action" }),
  },
  (t) => [
    index("chapter_style_voice_idx").on(t.voiceId),
    index("chapter_style_book_idx").on(t.bookId),
  ],
);

export const chapterVoiceSetting = pgTable(
  "chapter_voice_setting",
  {
    chapterId: uuid("chapter_id")
      .notNull()
      .references(() => chapter.id, { onDelete: "cascade" }),
    voiceId: uuid("voice_id")
      .notNull()
      .references(() => voice.id, { onDelete: "cascade" }),
    bookId: bookRef(),
    tuning: jsonb("tuning").$type<Tuning>().notNull().default({}),
    /** Dimensions the author allowed outside the voice's range. */
    overrides: integer("overrides")
      .array()
      .notNull()
      .default(sql`'{}'::integer[]`),
    reason: text("reason").notNull().default(""),
    status: text("status").$type<SettingStatus>().notNull().default("to_settle"),
    texture: jsonb("texture").$type<TextureOverride[]>().notNull().default([]),
    version: integer("version").notNull().default(1),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.chapterId, t.voiceId] }),
    index("chapter_voice_setting_voice_idx").on(t.voiceId),
    check("chapter_voice_setting_status_ck", sql`${t.status} in ('to_settle', 'settled')`),
  ],
);

export interface AuthorScore {
  score: number;
  reason: string;
}

export interface AuthorTags {
  person: string;
  addressedTo: string;
  form: string;
  literacy: string;
}

export const authorLibraryEntry = pgTable(
  "author_library_entry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: bookRef(),
    name: text("name").notNull(),
    work: text("work").notNull().default(""),
    tags: jsonb("tags").$type<AuthorTags>().notNull(),
    portrait: text("portrait").notNull().default(""),
    source: text("source").notNull().default(""),
    /** 31 entries, one per framework dimension; null = not scored. */
    scores: jsonb("scores").$type<(AuthorScore | null)[]>().notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("author_library_entry_name_uq").on(t.bookId, lower(t.name))],
);
