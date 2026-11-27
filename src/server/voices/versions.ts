/**
 * Voice versions: Save version snapshots the working copy with a change-log line and the
 * next number; the history diffs each snapshot with the one before. Snapshots are never
 * updated (there is no update path).
 */
import { count, desc, eq } from "drizzle-orm";
import {
  ChangeLogLine,
  VOICE_LIMITS,
  diffVoices,
  formatVersion,
  nextVersion,
  type VoiceDiff,
} from "@/shared/voice";
import type { Actor } from "../auth/actor";
import { BookValidationError, childIn, ownedBook, withBook } from "../books/core";
import { getDb } from "../db/client";
import { voice, voiceVersion } from "../db/schema";
import { voicesLog } from "./core";
import { z } from "zod";

export async function saveVersion(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
  input: { changeLog?: unknown; major?: unknown },
): Promise<{ id: string; number: string }> {
  const changeLog = ChangeLogLine.parse(input.changeLog);
  const major = z.boolean().parse(input.major ?? false);
  return withBook(actor, bookId, "voices.version.save", async (tx, owned) => {
    const row = await childIn(tx, voice, owned.id, voiceId);
    const versions = await tx
      .select({
        major: voiceVersion.major,
        minor: voiceVersion.minor,
        contentHash: voiceVersion.contentHash,
        snapshot: voiceVersion.snapshot,
      })
      .from(voiceVersion)
      .where(eq(voiceVersion.voiceId, row.id))
      .orderBy(desc(voiceVersion.major), desc(voiceVersion.minor))
      .limit(1);
    const latest = versions[0] ?? null;
    const refuse = (reason: "unchanged" | "limit", message: string) => {
      voicesLog().warn(
        {
          event: "voice.version.refused",
          userId: actor.userId,
          bookId: owned.id,
          voiceId: row.id,
          reason,
        },
        "version refused",
      );
      throw new BookValidationError(message);
    };
    if (latest && latest.contentHash === row.contentHash) {
      refuse("unchanged", "Nothing changed since the last version.");
    }
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(voiceVersion)
      .where(eq(voiceVersion.voiceId, row.id));
    if (n >= VOICE_LIMITS.versionsPerVoice) {
      refuse("limit", `A voice can have at most ${VOICE_LIMITS.versionsPerVoice} versions.`);
    }
    const num = nextVersion(latest, major);
    const snapshot = { name: row.name, status: row.status, content: row.content };
    const [created] = await tx
      .insert(voiceVersion)
      .values({
        voiceId: row.id,
        bookId: owned.id,
        major: num.major,
        minor: num.minor,
        changeLog,
        snapshot,
        contentHash: row.contentHash,
      })
      .returning({ id: voiceVersion.id });
    if (!created) throw new Error("version insert returned nothing");
    const diff = diffVoices(latest?.snapshot ?? null, snapshot);
    voicesLog().info(
      {
        event: "voice.version.saved",
        userId: actor.userId,
        bookId: owned.id,
        voiceId: row.id,
        versionId: created.id,
        number: formatVersion(num),
        dimsChanged: diff.dims.length,
        sectionsChanged: diff.sections.length,
      },
      "voice version saved",
    );
    return { id: created.id, number: formatVersion(num) };
  });
}

/** How many versions the history shows (newest first). */
export const HISTORY_SHOWN = 50;

export interface HistoryItem {
  id: string;
  number: string;
  changeLog: string;
  createdAt: Date;
  diff: VoiceDiff;
}

/** Versions newest first, each with what changed since the one before. */
export async function voiceHistory(
  actor: Actor,
  bookId: unknown,
  voiceId: unknown,
): Promise<HistoryItem[]> {
  const owned = await ownedBook(actor, bookId, "voices.history");
  const db = getDb();
  const row = await childIn(db, voice, owned.id, voiceId);
  const started = performance.now();
  // The newest HISTORY_SHOWN versions, plus the one before them as the first diff's base.
  const versions = (
    await db
      .select()
      .from(voiceVersion)
      .where(eq(voiceVersion.voiceId, row.id))
      .orderBy(desc(voiceVersion.major), desc(voiceVersion.minor))
      .limit(HISTORY_SHOWN + 1)
  ).reverse();
  const items = versions
    .map((v, i) => ({
      id: v.id,
      number: formatVersion(v),
      changeLog: v.changeLog,
      createdAt: v.createdAt,
      diff: diffVoices(versions[i - 1]?.snapshot ?? null, v.snapshot),
    }))
    .slice(-HISTORY_SHOWN);
  voicesLog().debug(
    {
      event: "voice.diff",
      voiceId: row.id,
      versions: items.length,
      ms: Math.round(performance.now() - started),
    },
    "history built",
  );
  return items.reverse();
}
