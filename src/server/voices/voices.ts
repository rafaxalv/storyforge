/**
 * Voices: create (empty or a copy), read, edit their working copy part by part, delete.
 * Every edit goes through `editVoice` (core.ts).
 */
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { DIMENSIONS } from "@/shared/framework";
import { VOICE_TYPES, isVoiceId, voiceIdHint, type VoiceType } from "@/shared/id-scheme";
import {
  DimValue,
  Offset,
  Reference,
  Rule,
  Layer,
  Tags,
  Texture,
  TextureTarget,
  VOICE_LIMITS,
  VOICE_STATUSES,
  VoiceName,
  emptyContent,
  emptyLayer,
  type Layer as LayerT,
  type VoiceContent,
} from "@/shared/voice";
import type { Actor } from "../auth/actor";
import {
  BookValidationError,
  childIn,
  isUniqueViolation,
  languagesOf,
  ownedBook,
  withBook,
  type Db,
} from "../books/core";
import { getDb } from "../db/client";
import {
  authorLibraryEntry,
  chapter,
  chapterStyle,
  character,
  voice,
  voiceVersion,
} from "../db/schema";
import {
  checkVoiceLimit,
  contentHash,
  editVoice,
  voicesLog,
  writeVoiceContent,
  type EditResult,
  type VoiceRow,
} from "./core";

const DUPLICATE_ID = "This book already has a voice with that id.";

const VoiceTypeInput = z.enum(VOICE_TYPES, { error: "Pick a voice type" });

export interface CreateVoiceInput {
  code?: unknown;
  type?: unknown;
  name?: unknown;
  /** A voice of the same book to copy. */
  copyOf?: unknown;
}

export async function createVoice(
  actor: Actor,
  bookId: unknown,
  input: CreateVoiceInput,
): Promise<{ id: string }> {
  const type = VoiceTypeInput.parse(input.type);
  const code = z
    .string()
    .trim()
    .parse(input.code ?? "");
  if (!isVoiceId(code, type)) throw new BookValidationError(voiceIdHint(type), "code");
  const name = VoiceName.parse(input.name);
  return withBook(actor, bookId, "voices.create", async (tx, owned) => {
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(voice)
      .where(eq(voice.bookId, owned.id));
    checkVoiceLimit(n, VOICE_LIMITS.voicesPerBook, "voices", "voices in a book");
    let content: VoiceContent = emptyContent();
    const copying = input.copyOf !== undefined && input.copyOf !== null && input.copyOf !== "";
    if (copying)
      content = structuredClone((await childIn(tx, voice, owned.id, input.copyOf)).content);
    try {
      const [row] = await tx
        .insert(voice)
        .values({
          bookId: owned.id,
          code,
          type,
          name,
          status: "draft",
          content,
          contentHash: contentHash({ name, status: "draft", content }),
        })
        .returning({ id: voice.id });
      if (!row) throw new Error("voice insert returned nothing");
      voicesLog().info(
        {
          event: "voice.created",
          userId: actor.userId,
          bookId: owned.id,
          voiceId: row.id,
          type,
          copied: copying,
        },
        "voice created",
      );
      return row;
    } catch (err) {
      if (isUniqueViolation(err, "voice_code_uq"))
        throw new BookValidationError(DUPLICATE_ID, "code");
      throw err;
    }
  });
}

export interface VoiceListItem {
  id: string;
  code: string;
  type: VoiceType;
  name: string;
  status: VoiceRow["status"];
}

const listColumns = {
  id: voice.id,
  code: voice.code,
  type: voice.type,
  name: voice.name,
  status: voice.status,
};

export function voicesOf(db: Db, bookId: string): Promise<VoiceListItem[]> {
  return db
    .select(listColumns)
    .from(voice)
    .where(eq(voice.bookId, bookId))
    .orderBy(asc(voice.code));
}

export async function listVoices(actor: Actor, bookId: unknown): Promise<VoiceListItem[]> {
  const owned = await ownedBook(actor, bookId, "voices.list");
  return voicesOf(getDb(), owned.id);
}

export interface VoicePage {
  voice: VoiceRow;
  /** The latest saved version, or null before the first. */
  latest: { id: string; major: number; minor: number; createdAt: Date } | null;
  /** The working copy differs from the latest version (always true before the first). */
  changed: boolean;
  languages: { code: string; name: string }[];
  usedIn: {
    chapters: { id: string; code: string }[];
    characters: { id: string; name: string }[];
  };
  authors: { id: string; name: string }[];
}

export async function getVoice(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
): Promise<VoicePage> {
  const owned = await ownedBook(actor, bookId, "voices.get");
  const db = getDb();
  const row = await childIn(db, voice, owned.id, voiceId);
  const [latest] = await db
    .select({
      id: voiceVersion.id,
      major: voiceVersion.major,
      minor: voiceVersion.minor,
      createdAt: voiceVersion.createdAt,
      contentHash: voiceVersion.contentHash,
    })
    .from(voiceVersion)
    .where(eq(voiceVersion.voiceId, row.id))
    .orderBy(desc(voiceVersion.major), desc(voiceVersion.minor))
    .limit(1);
  const [languages, chapters, characters, authors] = await Promise.all([
    languagesOf(db, owned.id),
    db
      .select({ id: chapter.id, code: chapter.code })
      .from(chapterStyle)
      .innerJoin(chapter, eq(chapter.id, chapterStyle.chapterId))
      .where(
        and(
          eq(chapterStyle.bookId, owned.id),
          eq(chapterStyle.voiceId, row.id),
          isNull(chapter.removedAt),
        ),
      )
      .orderBy(asc(chapter.code)),
    db
      .select({ id: character.id, name: character.name })
      .from(character)
      .where(and(eq(character.bookId, owned.id), eq(character.speechVoiceCode, row.code)))
      .orderBy(asc(character.name)),
    db
      .select({ id: authorLibraryEntry.id, name: authorLibraryEntry.name })
      .from(authorLibraryEntry)
      .where(eq(authorLibraryEntry.bookId, owned.id))
      .orderBy(asc(authorLibraryEntry.name)),
  ]);
  return {
    voice: row,
    latest: latest
      ? { id: latest.id, major: latest.major, minor: latest.minor, createdAt: latest.createdAt }
      : null,
    changed: !latest || latest.contentHash !== row.contentHash,
    languages: languages.map((l) => ({ code: l.code, name: l.name })),
    usedIn: { chapters, characters },
    authors,
  };
}

/* ---------- profile and dimensions ---------- */

export interface ProfileInput {
  name?: unknown;
  status?: unknown;
  whoWhen?: unknown;
  basedOn?: unknown;
  literacyNote?: unknown;
  tags?: unknown;
}

const ProfileFields = z.strictObject({
  name: VoiceName.optional(),
  status: z.enum(VOICE_STATUSES).optional(),
  whoWhen: z.string().optional(),
  basedOn: z.string().optional(),
  literacyNote: z.string().optional(),
  tags: Tags.optional(),
});

export async function setProfile(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
  version: unknown,
  input: ProfileInput,
): Promise<EditResult> {
  return editVoice(actor, bookId, voiceId, version, "profile", (row) => {
    const f = ProfileFields.parse(
      Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)),
    );
    const c = row.content;
    if (f.whoWhen !== undefined) c.whoWhen = f.whoWhen;
    if (f.basedOn !== undefined) c.basedOn = f.basedOn;
    if (f.literacyNote !== undefined) c.literacyNote = f.literacyNote;
    if (f.tags !== undefined) c.tags = f.tags;
    return { name: f.name, status: f.status, content: c };
  });
}

const DimNumber = z.number().int().min(1).max(DIMENSIONS.length);

/** Sets one dimension (base, range, note), or clears it with `null`. */
export async function setDimension(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
  version: unknown,
  n: unknown,
  value: unknown,
): Promise<EditResult> {
  return editVoice(actor, bookId, voiceId, version, "dimension", (row) => {
    const num = DimNumber.parse(n);
    const dim = value === null ? null : DimValue.parse(value);
    row.content.dims[num - 1] = dim;
    return { content: row.content };
  });
}

/* ---------- texts ---------- */

const TOP_TEXTS = ["whoWhen", "basedOn", "neighbours", "openDecisions", "literacyNote"] as const;
const LAYER_TEXTS = [
  "vocabulary",
  "phraseBuilding",
  "address",
  "literacyMarkers",
  "functionWords",
  "referenceParagraph",
] as const;
export type LayerText = (typeof LAYER_TEXTS)[number];

async function layerOf(
  tx: Db,
  bookId: string,
  content: VoiceContent,
  lang: unknown,
): Promise<LayerT> {
  const code = z.string().parse(lang);
  const codes = (await languagesOf(tx, bookId)).map((l) => l.code);
  if (!codes.includes(code)) throw new BookValidationError("This book has no such language.");
  content.layers[code] ??= emptyLayer();
  return content.layers[code];
}

/** Sets a free text of the voice (`field`) or of one language layer (`lang` + `field`). */
export async function setText(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
  version: unknown,
  input: { field?: unknown; lang?: unknown; value?: unknown },
): Promise<EditResult> {
  const value = z.string().parse(input.value ?? "");
  const inLayer = input.lang !== undefined && input.lang !== null && input.lang !== "";
  const field = inLayer
    ? z.enum(LAYER_TEXTS).parse(input.field)
    : z.enum(TOP_TEXTS).parse(input.field);
  return editVoice(
    actor,
    bookId,
    voiceId,
    version,
    inLayer ? "layer" : "text",
    async (row, owned, tx) => {
      if (inLayer) {
        const layer = await layerOf(tx, owned.id, row.content, input.lang);
        layer[field as LayerText] = value;
      } else {
        row.content[field as (typeof TOP_TEXTS)[number]] = value;
      }
      return { content: row.content };
    },
  );
}

/* ---------- lists (rules, references, texture, layer lists) ---------- */

export const LIST_PATHS = [
  "rules.voice",
  "rules.feeling",
  "rules.technique",
  "rules.scene",
  "references",
  "texture.blend",
  "texture.caps",
  "texture.guidance",
  "layer.references",
  "layer.rules",
  "layer.offsets",
  "layer.targets",
] as const;
export type ListPath = (typeof LIST_PATHS)[number];

const ITEM: Record<ListPath, z.ZodType> = {
  "rules.voice": Rule,
  "rules.feeling": Rule,
  "rules.technique": Rule,
  "rules.scene": Rule,
  references: Reference,
  "texture.blend": Reference,
  "texture.caps": Texture.shape.caps.element,
  "texture.guidance": Texture.shape.guidance.element,
  "layer.references": Reference,
  "layer.rules": Layer.shape.rules.element,
  "layer.offsets": Offset,
  "layer.targets": TextureTarget,
};

const PART: Record<ListPath, string> = {
  "rules.voice": "rules",
  "rules.feeling": "rules",
  "rules.technique": "rules",
  "rules.scene": "rules",
  references: "references",
  "texture.blend": "texture",
  "texture.caps": "texture",
  "texture.guidance": "texture",
  "layer.references": "layer",
  "layer.rules": "layer",
  "layer.offsets": "layer",
  "layer.targets": "layer",
};

export const LIST_OPS = ["add", "update", "remove", "up", "down"] as const;
export type ListOp = (typeof LIST_OPS)[number];

export interface ListOpInput {
  list?: unknown;
  lang?: unknown;
  op?: unknown;
  index?: unknown;
  item?: unknown;
}

async function listIn(
  tx: Db,
  bookId: string,
  content: VoiceContent,
  path: ListPath,
  lang: unknown,
) {
  switch (path) {
    case "rules.voice":
    case "rules.feeling":
    case "rules.technique":
    case "rules.scene":
      return content.rules[path.slice(6) as keyof VoiceContent["rules"]] as unknown[];
    case "references":
      return content.references as unknown[];
    case "texture.blend":
      return content.texture.blend as unknown[];
    case "texture.caps":
      return content.texture.caps as unknown[];
    case "texture.guidance":
      return content.texture.guidance as unknown[];
    default: {
      const layer = await layerOf(tx, bookId, content, lang);
      const key = path.slice(6) as "references" | "rules" | "offsets" | "targets";
      return layer[key] as unknown[];
    }
  }
}

/** Adds, edits, removes or moves one item of a list inside the voice. */
export async function listOp(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
  version: unknown,
  input: ListOpInput,
): Promise<EditResult> {
  const path = z.enum(LIST_PATHS).parse(input.list);
  const op = z.enum(LIST_OPS).parse(input.op);
  return editVoice(actor, bookId, voiceId, version, PART[path], async (row, owned, tx) => {
    const item: unknown =
      op === "add" || op === "update" ? ITEM[path].parse(input.item) : undefined;
    const list = await listIn(tx, owned.id, row.content, path, input.lang);
    if (item && typeof item === "object" && "authorId" in item && item.authorId) {
      await childIn(tx, authorLibraryEntry, owned.id, item.authorId);
    }
    if (op === "add") {
      list.push(item);
    } else {
      const index = z
        .number()
        .int()
        .min(0)
        .max(list.length - 1)
        .safeParse(input.index);
      if (!index.success) throw new BookValidationError("That item is gone. Reload the page.");
      const i = index.data;
      if (op === "update") list[i] = item;
      if (op === "remove") list.splice(i, 1);
      const j = op === "up" ? i - 1 : op === "down" ? i + 1 : -1;
      if ((op === "up" || op === "down") && j >= 0 && j < list.length) {
        [list[i], list[j]] = [list[j], list[i]];
      }
    }
    return { content: row.content };
  });
}

/* ---------- delete ---------- */

export async function deleteVoice(actor: Actor, bookId: unknown, voiceId: unknown): Promise<void> {
  await withBook(actor, bookId, "voices.delete", async (tx, owned) => {
    const row = await childIn(tx, voice, owned.id, voiceId);
    // Chapters removed in the outline don't block: they lose the voice with it.
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(chapterStyle)
      .innerJoin(chapter, eq(chapter.id, chapterStyle.chapterId))
      .where(and(eq(chapterStyle.voiceId, row.id), isNull(chapter.removedAt)));
    if (n > 0) {
      voicesLog().warn(
        {
          event: "voice.delete.refused",
          userId: actor.userId,
          bookId: owned.id,
          voiceId: row.id,
          chapters: n,
        },
        "voice in use",
      );
      throw new BookValidationError(
        `${n === 1 ? "One chapter uses" : `${n} chapters use`} this voice. Give ${n === 1 ? "it" : "them"} another voice first.`,
      );
    }
    await tx.update(chapterStyle).set({ voiceId: null }).where(eq(chapterStyle.voiceId, row.id));
    await tx.delete(voice).where(eq(voice.id, row.id));
    voicesLog().info(
      { event: "voice.deleted", userId: actor.userId, bookId: owned.id, voiceId: row.id },
      "voice deleted",
    );
  });
}

/**
 * Removes a language's layer from every voice's working copy (saved versions keep theirs);
 * runs inside `removeLanguage`'s transaction. Returns how many voices had that layer.
 */
export async function stripVoiceLanguage(tx: Db, bookId: string, code: string): Promise<number> {
  const voices = await tx
    .select({ id: voice.id, name: voice.name, status: voice.status, content: voice.content })
    .from(voice)
    .where(
      and(eq(voice.bookId, bookId), sql`jsonb_exists(${voice.content} -> 'layers', ${code}::text)`),
    );
  for (const v of voices) {
    delete v.content.layers[code];
    await writeVoiceContent(tx, v, v.content);
  }
  return voices.length;
}
