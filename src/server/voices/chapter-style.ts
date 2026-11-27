/**
 * Chapter writing styles: a chapter's voice in use and, per voice it has used, the tuning
 * (offsets from the voice's base), reason, status and texture overrides. Settings of other
 * voices stay when the voice in use changes.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { SPEECH_VOICE_TYPES } from "@/shared/id-scheme";
import {
  SETTING_STATUSES,
  TUNING_REFUSAL,
  TextureOverride,
  TextureOverrides,
  chapterValue,
  checkTuning,
  isOutside,
  text,
  tuningLine,
  type TextureOverride as TextureOverrideT,
  type VoiceContent,
  type Tuning,
} from "@/shared/voice";
import { NotFound, type Actor } from "../auth/actor";
import {
  BookValidationError,
  Conflict,
  Version,
  childIn,
  dbNow,
  idOf,
  ownedBook,
  withBook,
  type Db,
  type Tx,
} from "../books/core";
import { getDb } from "../db/client";
import { chapter, chapterStyle, chapterVoiceSetting, voice } from "../db/schema";
import { chapterLog } from "./core";

export type SettingRow = typeof chapterVoiceSetting.$inferSelect;

export interface ChapterStyle {
  chapterId: string;
  /** The voice in use, with its dimensions, or null. */
  voice: {
    id: string;
    code: string;
    name: string;
    dims: (typeof voice.$inferSelect)["content"]["dims"];
  } | null;
  setting: SettingRow | null;
  /** Voices a chapter can use (not speech voices). */
  options: { id: string; code: string; name: string }[];
  tuningLine: string;
}

export async function getChapterStyle(
  actor: Actor,
  bookId: unknown,
  chapterId: unknown,
): Promise<ChapterStyle> {
  const owned = await ownedBook(actor, bookId, "chapter.style.get");
  const db = getDb();
  const ch = await childIn(db, chapter, owned.id, chapterId);
  const [[style], all] = await Promise.all([
    db.select().from(chapterStyle).where(eq(chapterStyle.chapterId, ch.id)),
    db
      .select({ id: voice.id, code: voice.code, name: voice.name, type: voice.type })
      .from(voice)
      .where(eq(voice.bookId, owned.id))
      .orderBy(asc(voice.code)),
  ]);
  // Only the voice in use needs its dimensions.
  const [inUse] = style?.voiceId
    ? await db
        .select({ id: voice.id, code: voice.code, name: voice.name, content: voice.content })
        .from(voice)
        .where(eq(voice.id, style.voiceId))
    : [];
  let setting: SettingRow | null = null;
  if (inUse) {
    [setting = null] = await db
      .select()
      .from(chapterVoiceSetting)
      .where(
        and(eq(chapterVoiceSetting.chapterId, ch.id), eq(chapterVoiceSetting.voiceId, inUse.id)),
      );
  }
  return {
    chapterId: ch.id,
    voice: inUse
      ? { id: inUse.id, code: inUse.code, name: inUse.name, dims: inUse.content.dims }
      : null,
    setting,
    options: all
      .filter((v) => !SPEECH_VOICE_TYPES.includes(v.type))
      .map((v) => ({ id: v.id, code: v.code, name: v.name })),
    tuningLine: setting ? tuningLine(setting.tuning) : "",
  };
}

/** Voice codes in use per chapter of the actor's book, for the chapter cells. */
export async function listChapterVoices(
  actor: Actor,
  bookId: unknown,
): Promise<Map<string, string>> {
  const owned = await ownedBook(actor, bookId, "chapter.style.list");
  return chapterVoiceCodes(getDb(), owned.id);
}

/** Voice codes in use per chapter, for the chapter cells. */
export async function chapterVoiceCodes(db: Db, bookId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ chapterId: chapterStyle.chapterId, code: voice.code })
    .from(chapterStyle)
    .innerJoin(voice, eq(voice.id, chapterStyle.voiceId))
    .where(eq(chapterStyle.bookId, bookId));
  return new Map(rows.map((r) => [r.chapterId, r.code]));
}

/** Picks the chapter's voice in use (null: no voice); creates its setting when new. */
export async function setChapterVoice(
  actor: Actor,
  bookId: unknown,
  chapterId: unknown,
  voiceId: unknown,
): Promise<void> {
  await withBook(actor, bookId, "chapter.style.voice", async (tx, owned) => {
    const ch = await childIn(tx, chapter, owned.id, chapterId);
    let id: string | null = null;
    if (voiceId !== null && voiceId !== undefined && voiceId !== "") {
      const v = await childIn(tx, voice, owned.id, voiceId);
      if (SPEECH_VOICE_TYPES.includes(v.type))
        throw new BookValidationError("A speech voice can't be a chapter's voice.", "voiceId");
      id = v.id;
      await tx
        .insert(chapterVoiceSetting)
        .values({ chapterId: ch.id, voiceId: v.id, bookId: owned.id })
        .onConflictDoNothing();
    }
    await tx
      .insert(chapterStyle)
      .values({ chapterId: ch.id, bookId: owned.id, voiceId: id })
      .onConflictDoUpdate({ target: chapterStyle.chapterId, set: { voiceId: id } });
    chapterLog().info(
      {
        event: "chapter.style.voice.set",
        userId: actor.userId,
        bookId: owned.id,
        chapterId: ch.id,
        voiceId: id,
      },
      "chapter voice set",
    );
  });
}

/** Loads the chapter's setting for a voice inside the lock, checking the expected version. */
async function settingFor(
  tx: Tx,
  bookId: string,
  chapterId: unknown,
  voiceId: unknown,
  version: unknown,
  actor: Actor,
) {
  const expected = Version.parse(version);
  const ch = await childIn(tx, chapter, bookId, chapterId);
  // Only the voice's dimensions, not its whole working copy.
  const [v] = await tx
    .select({ id: voice.id, dims: sql<VoiceContent["dims"]>`${voice.content} -> 'dims'` })
    .from(voice)
    .where(and(eq(voice.id, idOf(voiceId)), eq(voice.bookId, bookId)));
  if (!v) throw new NotFound();
  const [s] = await tx
    .select()
    .from(chapterVoiceSetting)
    .where(and(eq(chapterVoiceSetting.chapterId, ch.id), eq(chapterVoiceSetting.voiceId, v.id)));
  if (!s) throw new BookValidationError("Pick this voice for the chapter first.");
  if (s.version !== expected) {
    chapterLog().warn(
      {
        event: "chapter.style.conflict",
        userId: actor.userId,
        bookId,
        chapterId: ch.id,
        voiceId: v.id,
      },
      "chapter setting changed elsewhere",
    );
    throw new Conflict("chapter-style");
  }
  return { ch, v, s };
}

async function writeSetting(
  tx: Tx,
  s: SettingRow,
  set: Partial<Pick<SettingRow, "tuning" | "overrides" | "reason" | "status" | "texture">>,
): Promise<number> {
  const [row] = await tx
    .update(chapterVoiceSetting)
    .set({ ...set, version: sql`${chapterVoiceSetting.version} + 1`, updatedAt: dbNow() })
    .where(
      and(
        eq(chapterVoiceSetting.chapterId, s.chapterId),
        eq(chapterVoiceSetting.voiceId, s.voiceId),
        eq(chapterVoiceSetting.version, s.version),
      ),
    )
    .returning({ version: chapterVoiceSetting.version });
  if (!row) throw new Conflict("chapter-style");
  return row.version;
}

const TuneInput = z.strictObject({
  n: z.number().int().min(1).max(31),
  value: z.number().int().nullable(),
  override: z.boolean(),
});

/** Moves one dimension of the chapter's tuning for a voice (null: back to the base). */
export async function tuneChapter(
  actor: Actor,
  bookId: unknown,
  chapterId: unknown,
  voiceId: unknown,
  version: unknown,
  change: unknown,
): Promise<{ version: number }> {
  const c = TuneInput.parse(change);
  return withBook(actor, bookId, "chapter.style.tune", async (tx, owned) => {
    const { ch, v, s } = await settingFor(tx, owned.id, chapterId, voiceId, version, actor);
    const result = checkTuning(v.dims, s, c);
    if (!result.ok) {
      chapterLog().warn(
        {
          event: "chapter.tuning.refused",
          userId: actor.userId,
          bookId: owned.id,
          chapterId: ch.id,
          voiceId: v.id,
          dim: c.n,
          reason: result.reason,
        },
        "tuning refused",
      );
      throw new BookValidationError(TUNING_REFUSAL[result.reason], `dim.${c.n}`);
    }
    const next = await writeSetting(tx, s, {
      tuning: result.state.tuning,
      overrides: [...result.state.overrides],
    });
    const outside = Object.entries(result.state.tuning).filter(([n, off]) => {
      const d = v.dims[Number(n) - 1] ?? null;
      return isOutside(d, chapterValue(d, off));
    }).length;
    chapterLog().info(
      {
        event: "chapter.tuning.saved",
        userId: actor.userId,
        bookId: owned.id,
        chapterId: ch.id,
        voiceId: v.id,
        tuned: Object.keys(result.state.tuning).length,
        outside,
        version: next,
      },
      "tuning saved",
    );
    return { version: next };
  });
}

/** Clears the tuning (and its overrides) back to the voice's base. */
export async function resetTuning(
  actor: Actor,
  bookId: unknown,
  chapterId: unknown,
  voiceId: unknown,
  version: unknown,
): Promise<{ version: number }> {
  return withBook(actor, bookId, "chapter.style.reset", async (tx, owned) => {
    const { ch, v, s } = await settingFor(tx, owned.id, chapterId, voiceId, version, actor);
    const next = await writeSetting(tx, s, { tuning: {} as Tuning, overrides: [] });
    chapterLog().info(
      {
        event: "chapter.tuning.saved",
        userId: actor.userId,
        bookId: owned.id,
        chapterId: ch.id,
        voiceId: v.id,
        tuned: 0,
        outside: 0,
        version: next,
      },
      "tuning reset",
    );
    return { version: next };
  });
}

const Reason = text(2_000);

/** The setting's reason and status. A reason can't be cleared while overrides exist. */
export async function setChapterSetting(
  actor: Actor,
  bookId: unknown,
  chapterId: unknown,
  voiceId: unknown,
  version: unknown,
  input: { reason?: unknown; status?: unknown },
): Promise<{ version: number }> {
  const reason = input.reason === undefined ? undefined : Reason.parse(input.reason);
  const status =
    input.status === undefined ? undefined : z.enum(SETTING_STATUSES).parse(input.status);
  return withBook(actor, bookId, "chapter.style.setting", async (tx, owned) => {
    const { ch, v, s } = await settingFor(tx, owned.id, chapterId, voiceId, version, actor);
    if (reason !== undefined && !reason && s.overrides.length > 0) {
      throw new BookValidationError(
        "This chapter overrides the voice's range; keep a reason, or bring those values back first.",
        "reason",
      );
    }
    const next = await writeSetting(tx, s, {
      ...(reason !== undefined ? { reason } : {}),
      ...(status !== undefined ? { status } : {}),
    });
    if (status !== undefined) {
      chapterLog().info(
        {
          event: "chapter.style.status",
          userId: actor.userId,
          bookId: owned.id,
          chapterId: ch.id,
          voiceId: v.id,
          status,
        },
        "chapter setting status",
      );
    }
    return { version: next };
  });
}

/** Adds (or replaces, by measure) or removes a texture override. */
export async function textureOverrideOp(
  actor: Actor,
  bookId: unknown,
  chapterId: unknown,
  voiceId: unknown,
  version: unknown,
  input: { op?: unknown; item?: unknown; key?: unknown },
): Promise<{ version: number }> {
  const op = z.enum(["add", "remove"]).parse(input.op);
  const item = op === "add" ? TextureOverride.parse(input.item) : undefined;
  const key = op === "remove" ? z.string().parse(input.key) : undefined;
  return withBook(actor, bookId, "chapter.style.texture", async (tx, owned) => {
    const { ch, v, s } = await settingFor(tx, owned.id, chapterId, voiceId, version, actor);
    let texture: TextureOverrideT[] = s.texture.filter((t) => t.key !== (item?.key ?? key));
    if (item) texture = [...texture, item];
    texture = TextureOverrides.parse(texture);
    const next = await writeSetting(tx, s, { texture });
    chapterLog().info(
      {
        event: "chapter.texture.saved",
        userId: actor.userId,
        bookId: owned.id,
        chapterId: ch.id,
        voiceId: v.id,
        overrides: texture.length,
      },
      "texture overrides saved",
    );
    return { version: next };
  });
}
