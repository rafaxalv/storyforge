/**
 * Stored research files: removal with their document, their book and their author's
 * account, and a sweep for files whose document is gone. Logs counts only.
 */
import { inArray } from "drizzle-orm";
import { getDb } from "../db/client";
import { researchDoc } from "../db/schema";
import { enqueue } from "../jobs/queue";
import { QUEUES } from "../jobs/names";
import { log } from "../log";
import { getStorage } from "../storage";
import { ROOT_PREFIX, bookPrefix, docIdOfKey, userPrefix } from "../storage/keys";

/** Removes one file; a failure is logged and left for the sweep. */
export async function removeStoredFile(key: string): Promise<void> {
  try {
    await getStorage().delete(key);
  } catch (err) {
    log("library").warn(
      { event: "research.file.delete.failed", code: (err as { name?: string }).name },
      "file left for the sweep",
    );
  }
}

/** Queues removal of every file of a deleted book (the job retries). */
export async function queueBookFilesPurge(userId: string, bookId: string): Promise<void> {
  await enqueue(QUEUES.libraryFilesPurge, { userId, bookId });
}

/** The `library.files.purge` job: every file under the book's prefix. */
export async function purgeBookFiles(userId: string, bookId: string): Promise<number> {
  const started = performance.now();
  const deleted = await getStorage().deletePrefix(bookPrefix(userId, bookId));
  log("jobs").info(
    {
      event: "library.files.purge",
      prefix: "book",
      bookId,
      deleted,
      ms: Math.round(performance.now() - started),
    },
    "book files purged",
  );
  return deleted;
}

/** The `files` account-purge step: every file of the user. */
export async function purgeUserFiles(userId: string): Promise<number> {
  const started = performance.now();
  const deleted = await getStorage().deletePrefix(userPrefix(userId));
  log("jobs").info(
    {
      event: "library.files.purge",
      prefix: "user",
      userId,
      deleted,
      ms: Math.round(performance.now() - started),
    },
    "user files purged",
  );
  return deleted;
}

/**
 * The daily `library.files.sweep` job: lists every stored file and removes those whose
 * document row no longer exists. Each page is checked in one query, so a file whose
 * document exists is never removed.
 */
export async function sweepOrphanFiles(
  pageSize = 1000,
): Promise<{ scanned: number; deleted: number }> {
  const started = performance.now();
  const storage = getStorage();
  let scanned = 0;
  let deleted = 0;
  let after: string | undefined;
  for (;;) {
    const keys = await storage.list(ROOT_PREFIX, { after, limit: pageSize });
    if (keys.length === 0) break;
    scanned += keys.length;
    after = keys.at(-1);
    const byDoc = new Map<string, string>();
    // Keys that are not research files are not this sweep's to judge; they are left alone.
    for (const k of keys) {
      const id = docIdOfKey(k);
      if (id) byDoc.set(id, k);
    }
    const live = new Set(
      byDoc.size === 0
        ? []
        : (
            await getDb()
              .select({ id: researchDoc.id })
              .from(researchDoc)
              .where(inArray(researchDoc.id, [...byDoc.keys()]))
          ).map((r) => r.id),
    );
    for (const [id, key] of byDoc) {
      if (live.has(id)) continue;
      await storage.delete(key);
      deleted += 1;
    }
    if (keys.length < pageSize) break;
  }
  log("jobs").info(
    { event: "library.files.sweep", scanned, deleted, ms: Math.round(performance.now() - started) },
    "orphan files swept",
  );
  return { scanned, deleted };
}
