/**
 * Shared plumbing of the voices module: loggers, the content hash, limits, and `editVoice`,
 * the one path every change to a voice's working copy takes (book lock, stale check, schema
 * parse of the whole result, size cap, new hash, version bump).
 */
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { VOICE_LIMITS, VoiceContent, canonicalJson, type VoiceSnapshot } from "@/shared/voice";
import type { Actor } from "../auth/actor";
import {
  BookValidationError,
  Conflict,
  Version,
  childIn,
  dbNow,
  withBook,
  type Db,
  type OwnedBook,
  type Tx,
} from "../books/core";
import { voice } from "../db/schema";
import { log } from "../log";

/** Voices, versions and the Author Library: ids, kinds and counts only, never voice text. */
export const voicesLog = () => log("voices");
/** Chapter writing styles. */
export const chapterLog = () => log("voices:chapter");

export type VoiceRow = typeof voice.$inferSelect;

export function contentHash(s: VoiceSnapshot): string {
  return createHash("sha256")
    .update(canonicalJson({ name: s.name, status: s.status, content: s.content }))
    .digest("hex");
}

/** Fails with a form message when `count` already reached `limit`. */
export function checkVoiceLimit(count: number, limit: number, kind: string, what: string): void {
  if (count >= limit) {
    voicesLog().warn({ event: "voices.limit", kind, limit }, "limit reached");
    throw new BookValidationError(`At most ${limit} ${what}.`);
  }
}

/** Parses a whole working copy and enforces the size cap. */
export function checkContent(content: unknown): VoiceContent {
  const parsed = VoiceContent.parse(content);
  if (JSON.stringify(parsed).length > VOICE_LIMITS.contentChars) {
    throw new BookValidationError("This voice is too long to save. Shorten some of its texts.");
  }
  return parsed;
}

/**
 * Writes a voice's working copy: new content, its hash, a version bump and the DB clock.
 * With `expected`, only when the row still has that version; returns the new version, or
 * null when the row changed in between.
 */
export async function writeVoiceContent(
  tx: Db,
  row: Pick<VoiceRow, "id" | "name" | "status">,
  content: VoiceContent,
  opts: { name?: string; status?: VoiceRow["status"]; expected?: number } = {},
): Promise<number | null> {
  const name = opts.name ?? row.name;
  const status = opts.status ?? row.status;
  const where =
    opts.expected === undefined
      ? eq(voice.id, row.id)
      : and(eq(voice.id, row.id), eq(voice.version, opts.expected));
  const [updated] = await tx
    .update(voice)
    .set({
      name,
      status,
      content,
      contentHash: contentHash({ name, status, content }),
      version: sql`${voice.version} + 1`,
      updatedAt: dbNow(),
    })
    .where(where)
    .returning({ version: voice.version });
  return updated?.version ?? null;
}

export interface EditResult {
  version: number;
}

export interface VoiceEdit {
  name?: string;
  status?: VoiceRow["status"];
  content: VoiceContent;
}

/**
 * Applies `mutate` to the voice's current working copy, under the book lock, if the caller
 * still has the latest `version`. The whole result is parsed again (limits and uniqueness
 * included), so a part can never leave the voice in a shape the schema refuses.
 */
export async function editVoice(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
  version: unknown,
  part: string,
  mutate: (row: VoiceRow, owned: OwnedBook, tx: Tx) => Promise<VoiceEdit> | VoiceEdit,
): Promise<EditResult> {
  const expected = Version.parse(version);
  const started = performance.now();
  return withBook(actor, bookId, `voices.edit.${part}`, async (tx, owned) => {
    const row = await childIn(tx, voice, owned.id, voiceId);
    if (row.version !== expected) {
      voicesLog().warn(
        { event: "voice.conflict", userId: actor.userId, bookId: owned.id, voiceId: row.id, part },
        "voice changed elsewhere",
      );
      throw new Conflict("voice");
    }
    let next: VoiceEdit;
    try {
      next = await mutate(structuredClone(row), owned, tx);
      next = { ...next, content: checkContent(next.content) };
    } catch (err) {
      if (err instanceof ZodError || err instanceof BookValidationError) {
        voicesLog().warn(
          {
            event: "voice.refused",
            userId: actor.userId,
            bookId: owned.id,
            voiceId: row.id,
            part,
            reason: err instanceof ZodError ? (err.issues[0]?.code ?? "invalid") : "rule",
          },
          "voice change refused",
        );
      }
      throw err;
    }
    const updated = await writeVoiceContent(tx, row, next.content, {
      name: next.name,
      status: next.status,
      expected,
    });
    if (updated === null) throw new Conflict("voice");
    voicesLog().info(
      {
        event: "voice.saved",
        userId: actor.userId,
        bookId: owned.id,
        voiceId: row.id,
        part,
        version: updated,
        ms: Math.round(performance.now() - started),
      },
      "voice saved",
    );
    return { version: updated };
  });
}
