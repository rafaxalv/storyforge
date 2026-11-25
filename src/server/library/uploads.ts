/**
 * Uploaded research files (PDF and images): checks, storage, and reading them back for
 * their owner. The file's type comes from its first bytes, never from its name or the
 * browser; keys are built from ids only.
 */
import { and, count, eq, gt, ne, sql, sum } from "drizzle-orm";
import { DocTitle, LIBRARY_LIMITS } from "@/shared/library";
import type { Actor } from "../auth/actor";
import { checkLimit, childIn, ownedBook, withBook } from "../books/core";
import { getDb } from "../db/client";
import { researchDoc, researchFolder, user } from "../db/schema";
import { getEnv } from "../env";
import { getStorage, type StoredObject } from "../storage";
import { researchKey } from "../storage/keys";
import {
  MAX_UPLOAD_BYTES,
  UPLOAD_TYPES,
  UPLOAD_TYPES_HINT,
  cleanFileName,
  sniff,
  titleFromFileName,
} from "../storage/sniff";
import { libraryLog } from "./log";

export const UPLOAD_RATE = { count: 30, minutes: 10 } as const;

export type UploadRefusal = "type" | "size" | "quota" | "rate";

/** An upload the rules refuse; the message is safe to show. */
export class UploadRefused extends Error {
  constructor(
    public readonly reason: UploadRefusal,
    message: string,
  ) {
    super(message);
    this.name = "UploadRefused";
  }
}

/** Storage could not keep the file; nothing was saved. */
export class StorageFailed extends Error {
  constructor() {
    super("The file could not be stored. Try again.");
    this.name = "StorageFailed";
  }
}

const mb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

function refuse(
  actor: Actor,
  bookId: string,
  reason: UploadRefusal,
  message: string,
  bytes?: number,
): never {
  libraryLog().warn(
    { event: "research.upload.refused", userId: actor.userId, bookId, reason, bytes },
    "upload refused",
  );
  throw new UploadRefused(reason, message);
}

export async function uploadResearchFile(
  actor: Actor,
  bookId: unknown,
  input: { bytes: Uint8Array; fileName: string; folderId?: unknown; title?: unknown },
): Promise<{ id: string }> {
  const started = performance.now();
  const owned = await ownedBook(actor, bookId, "library.upload");
  const size = input.bytes.byteLength;
  if (size > MAX_UPLOAD_BYTES)
    refuse(actor, owned.id, "size", `The file is too large: ${UPLOAD_TYPES_HINT}.`, size);
  const type = sniff(input.bytes);
  if (!type)
    refuse(
      actor,
      owned.id,
      "type",
      `This kind of file can't be uploaded: ${UPLOAD_TYPES_HINT}.`,
      size,
    );
  const spec = UPLOAD_TYPES[type];
  if (size > spec.maxBytes)
    refuse(
      actor,
      owned.id,
      "size",
      `The file is too large: at most ${mb(spec.maxBytes)} for this type.`,
      size,
    );
  if (size === 0) refuse(actor, owned.id, "type", "The file is empty.", size);

  const fileName = cleanFileName(input.fileName);
  const title = DocTitle.parse(
    typeof input.title === "string" && input.title.trim()
      ? input.title
      : titleFromFileName(fileName),
  );
  const docId = crypto.randomUUID();
  const key = researchKey(owned.ownerId, owned.id, docId);
  const quota = getEnv().UPLOAD_QUOTA_MB * 1024 * 1024;

  await withBook(actor, owned.id, "library.upload", async (tx) => {
    // The owner row lock serializes this author's uploads across all their books.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, owned.ownerId)).for("update");
    const folderId =
      input.folderId === "" || input.folderId === null || input.folderId === undefined
        ? null
        : (await childIn(tx, researchFolder, owned.id, input.folderId)).id;
    const [used] = await tx
      .select({ bytes: sum(researchDoc.sizeBytes) })
      .from(researchDoc)
      .where(eq(researchDoc.ownerId, owned.ownerId));
    if (Number(used?.bytes ?? 0) + size > quota)
      refuse(
        actor,
        owned.id,
        "quota",
        `This would go past your storage quota of ${mb(quota)}.`,
        size,
      );
    const [recent] = await tx
      .select({ n: count() })
      .from(researchDoc)
      .where(
        and(
          eq(researchDoc.ownerId, owned.ownerId),
          ne(researchDoc.kind, "md"),
          gt(researchDoc.createdAt, sql`now() - ${`${UPLOAD_RATE.minutes} minutes`}::interval`),
        ),
      );
    if ((recent?.n ?? 0) >= UPLOAD_RATE.count)
      refuse(actor, owned.id, "rate", "Too many uploads. Wait a few minutes and try again.");
    const [n] = await tx
      .select({ n: count() })
      .from(researchDoc)
      .where(eq(researchDoc.bookId, owned.id));
    checkLimit(n?.n ?? 0, LIBRARY_LIMITS.researchDocs, "research-docs", "research documents");
    await tx.insert(researchDoc).values({
      id: docId,
      bookId: owned.id,
      ownerId: owned.ownerId,
      folderId,
      title,
      kind: spec.kind,
      fileKey: key,
      fileName,
      contentType: spec.contentType,
      sizeBytes: size,
      position: 0,
    });
  });

  try {
    await getStorage().put(key, input.bytes, spec.contentType);
  } catch {
    await getDb().delete(researchDoc).where(eq(researchDoc.id, docId));
    throw new StorageFailed();
  }
  libraryLog().info(
    {
      event: "research.upload.accepted",
      userId: actor.userId,
      bookId: owned.id,
      docId,
      type,
      bytes: size,
      ms: Math.round(performance.now() - started),
    },
    "upload stored",
  );
  return { id: docId };
}

export interface OwnedFile {
  object: StoredObject;
  fileName: string;
  contentType: string;
}

/** The stored file of an uploaded document, for its owner only. */
export async function readResearchFile(
  actor: Actor,
  bookId: unknown,
  docId: unknown,
): Promise<OwnedFile | null> {
  const owned = await ownedBook(actor, bookId, "library.file.read");
  const d = await childIn(getDb(), researchDoc, owned.id, docId);
  if (!d.fileKey || !d.contentType) return null;
  const object = await getStorage().get(d.fileKey);
  if (!object) return null;
  libraryLog().debug(
    {
      event: "files.served",
      userId: actor.userId,
      bookId: owned.id,
      docId: d.id,
      bytes: object.size,
    },
    "file served",
  );
  return { object, fileName: d.fileName ?? "file", contentType: d.contentType };
}
