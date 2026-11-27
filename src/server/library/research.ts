/**
 * Research: folders and documents written in the app (library rich text). Uploaded files
 * live in uploads.ts; their storage clean-up in files.ts.
 */
import { and, count, eq, sql } from "drizzle-orm";
import { DocTitle, FolderName, LIBRARY_LIMITS, MAX_CHARS } from "@/shared/library";
import {
  RichTextError,
  emptyDoc,
  parseRichText,
  textLength,
  type RichDoc,
} from "@/shared/rich-text";
import type { Actor } from "../auth/actor";
import {
  BookValidationError,
  Conflict,
  Version,
  checkLimit,
  childIn,
  dbNow,
  isUniqueViolation,
  ownedBook,
  withBook,
  type Db,
} from "../books/core";
import { getDb } from "../db/client";
import { researchDoc, researchFolder, type ResearchKind } from "../db/schema";
import { removeStoredFile } from "./files";
import { libraryLog } from "./log";

export interface FolderView {
  id: string;
  parentId: string | null;
  name: string;
}

export interface DocListItem {
  id: string;
  folderId: string | null;
  title: string;
  kind: ResearchKind;
  truthLabel: string | null;
  sizeBytes: number | null;
}

export interface ResearchIndex {
  folders: FolderView[];
  docs: DocListItem[];
  truthLabels: string[];
}

/** The folder tree and the documents (without bodies), for the panel. */
export async function getResearchIndex(actor: Actor, bookId: unknown): Promise<ResearchIndex> {
  const owned = await ownedBook(actor, bookId, "library.research.index");
  const db = getDb();
  const [folders, docs] = await Promise.all([
    db
      .select({
        id: researchFolder.id,
        parentId: researchFolder.parentId,
        name: researchFolder.name,
      })
      .from(researchFolder)
      .where(eq(researchFolder.bookId, owned.id))
      .orderBy(sql`lower(${researchFolder.name})`),
    db
      .select({
        id: researchDoc.id,
        folderId: researchDoc.folderId,
        title: researchDoc.title,
        kind: researchDoc.kind,
        truthLabel: researchDoc.truthLabel,
        sizeBytes: researchDoc.sizeBytes,
      })
      .from(researchDoc)
      .where(eq(researchDoc.bookId, owned.id))
      .orderBy(sql`lower(${researchDoc.title})`),
  ]);
  return { folders, docs, truthLabels: owned.truthLabels };
}

async function depthOf(db: Db, bookId: string, folderId: string | null): Promise<number> {
  let depth = 0;
  let current = folderId;
  while (current) {
    depth += 1;
    const row = await childIn(db, researchFolder, bookId, current);
    current = row.parentId;
    if (depth > LIBRARY_LIMITS.folderDepth + 1) break;
  }
  return depth;
}

/** "" / null / undefined → top level; otherwise a folder of this book. */
async function folderOrTop(db: Db, bookId: string, folderId: unknown): Promise<string | null> {
  if (folderId === "" || folderId === null || folderId === undefined) return null;
  return (await childIn(db, researchFolder, bookId, folderId)).id;
}

const DUPLICATE_FOLDER = "There is already a folder with that name here.";

export async function createFolder(
  actor: Actor,
  bookId: unknown,
  input: { name: unknown; parentId?: unknown },
): Promise<{ id: string }> {
  const name = FolderName.parse(input.name);
  return withBook(actor, bookId, "library.folder.create", async (tx, owned) => {
    const parentId = await folderOrTop(tx, owned.id, input.parentId);
    if ((await depthOf(tx, owned.id, parentId)) >= LIBRARY_LIMITS.folderDepth)
      throw new BookValidationError(
        `Folders can be nested at most ${LIBRARY_LIMITS.folderDepth} deep.`,
      );
    const [n] = await tx
      .select({ n: count() })
      .from(researchFolder)
      .where(eq(researchFolder.bookId, owned.id));
    checkLimit(n?.n ?? 0, LIBRARY_LIMITS.folders, "folders", "research folders");
    try {
      const [row] = await tx
        .insert(researchFolder)
        .values({ bookId: owned.id, parentId, name, position: 0 })
        .returning({ id: researchFolder.id });
      if (!row) throw new Error("folder insert returned nothing");
      libraryLog().info(
        {
          event: "research.folder.created",
          userId: actor.userId,
          bookId: owned.id,
          folderId: row.id,
        },
        "folder created",
      );
      return row;
    } catch (err) {
      if (isUniqueViolation(err, "research_folder_name_uq"))
        throw new BookValidationError(DUPLICATE_FOLDER, "name");
      throw err;
    }
  });
}

export async function renameFolder(
  actor: Actor,
  bookId: unknown,
  folderId: unknown,
  name: unknown,
): Promise<void> {
  const clean = FolderName.parse(name);
  await withBook(actor, bookId, "library.folder.rename", async (tx, owned) => {
    const folder = await childIn(tx, researchFolder, owned.id, folderId);
    try {
      await tx.update(researchFolder).set({ name: clean }).where(eq(researchFolder.id, folder.id));
    } catch (err) {
      if (isUniqueViolation(err, "research_folder_name_uq"))
        throw new BookValidationError(DUPLICATE_FOLDER, "name");
      throw err;
    }
    libraryLog().info(
      {
        event: "research.folder.renamed",
        userId: actor.userId,
        bookId: owned.id,
        folderId: folder.id,
      },
      "folder renamed",
    );
  });
}

/** Deletes an empty folder; a folder holding documents or folders is refused. */
export async function deleteFolder(
  actor: Actor,
  bookId: unknown,
  folderId: unknown,
): Promise<void> {
  await withBook(actor, bookId, "library.folder.delete", async (tx, owned) => {
    const folder = await childIn(tx, researchFolder, owned.id, folderId);
    const [docs] = await tx
      .select({ n: count() })
      .from(researchDoc)
      .where(eq(researchDoc.folderId, folder.id));
    const [subs] = await tx
      .select({ n: count() })
      .from(researchFolder)
      .where(eq(researchFolder.parentId, folder.id));
    if ((docs?.n ?? 0) + (subs?.n ?? 0) > 0) {
      libraryLog().warn(
        {
          event: "research.folder.delete.refused",
          userId: actor.userId,
          bookId: owned.id,
          folderId: folder.id,
          docs: docs?.n ?? 0,
          folders: subs?.n ?? 0,
        },
        "folder not empty",
      );
      throw new BookValidationError("Move or delete what is in this folder first.");
    }
    await tx.delete(researchFolder).where(eq(researchFolder.id, folder.id));
    libraryLog().info(
      {
        event: "research.folder.deleted",
        userId: actor.userId,
        bookId: owned.id,
        folderId: folder.id,
      },
      "folder deleted",
    );
  });
}

/** Creates a written (Markdown-like) document with an empty body. */
export async function createDoc(
  actor: Actor,
  bookId: unknown,
  input: { title: unknown; folderId?: unknown },
): Promise<{ id: string }> {
  const title = DocTitle.parse(input.title);
  return withBook(actor, bookId, "library.doc.create", async (tx, owned) => {
    const folderId = await folderOrTop(tx, owned.id, input.folderId);
    const [n] = await tx
      .select({ n: count() })
      .from(researchDoc)
      .where(eq(researchDoc.bookId, owned.id));
    checkLimit(n?.n ?? 0, LIBRARY_LIMITS.researchDocs, "research-docs", "research documents");
    const [row] = await tx
      .insert(researchDoc)
      .values({
        bookId: owned.id,
        ownerId: owned.ownerId,
        folderId,
        title,
        kind: "md",
        body: emptyDoc(),
        position: 0,
      })
      .returning({ id: researchDoc.id });
    if (!row) throw new Error("doc insert returned nothing");
    libraryLog().info(
      {
        event: "research.doc.created",
        userId: actor.userId,
        bookId: owned.id,
        docId: row.id,
        kind: "md",
      },
      "document created",
    );
    return row;
  });
}

export interface DocView {
  id: string;
  folderId: string | null;
  title: string;
  kind: ResearchKind;
  body: RichDoc | null;
  version: number;
  truthLabel: string | null;
  labelInList: boolean;
  fileName: string | null;
  contentType: string | null;
  sizeBytes: number | null;
  /** Chapters whose plan sources cite this document (filled once chapter plans exist, E05). */
  citedBy: { chapterId: string; code: string }[];
  updatedAt: Date;
}

export async function getDoc(actor: Actor, bookId: unknown, docId: unknown): Promise<DocView> {
  const owned = await ownedBook(actor, bookId, "library.doc.get");
  const d = await childIn(getDb(), researchDoc, owned.id, docId);
  return {
    id: d.id,
    folderId: d.folderId,
    title: d.title,
    kind: d.kind,
    body: d.body,
    version: d.version,
    truthLabel: d.truthLabel,
    labelInList: d.truthLabel === null || owned.truthLabels.includes(d.truthLabel),
    fileName: d.fileName,
    contentType: d.contentType,
    sizeBytes: d.sizeBytes,
    citedBy: [],
    updatedAt: d.updatedAt,
  };
}

/** Versioned save of a written document's body. */
export async function saveDocBody(
  actor: Actor,
  bookId: unknown,
  docId: unknown,
  body: unknown,
  version: unknown,
): Promise<{ version: number }> {
  const started = performance.now();
  const owned = await ownedBook(actor, bookId, "library.doc.save");
  const expected = Version.parse(version);
  const d = await childIn(getDb(), researchDoc, owned.id, docId);
  if (d.kind !== "md") throw new BookValidationError("Only written documents have text to edit.");
  let doc: RichDoc;
  try {
    doc = parseRichText(body, { maxChars: MAX_CHARS.researchDoc, nodes: "library" });
  } catch (err) {
    if (err instanceof RichTextError)
      libraryLog().warn(
        {
          event: "research.doc.rejected",
          userId: actor.userId,
          bookId: owned.id,
          docId: d.id,
          reason: err.reason,
        },
        "document rejected",
      );
    throw err;
  }
  const [row] = await getDb()
    .update(researchDoc)
    .set({ body: doc, version: sql`${researchDoc.version} + 1`, updatedAt: dbNow() })
    .where(and(eq(researchDoc.id, d.id), eq(researchDoc.version, expected)))
    .returning({ version: researchDoc.version });
  if (!row) {
    libraryLog().warn(
      {
        event: "library.conflict",
        userId: actor.userId,
        bookId: owned.id,
        target: "research-doc",
        docId: d.id,
      },
      "document changed elsewhere",
    );
    throw new Conflict("research-doc");
  }
  libraryLog().info(
    {
      event: "research.doc.saved",
      userId: actor.userId,
      bookId: owned.id,
      docId: d.id,
      version: row.version,
      chars: textLength(doc),
      ms: Math.round(performance.now() - started),
    },
    "document saved",
  );
  return row;
}

/** Title, truth label (must be one of the book's labels, or "" for none) and folder. */
export async function updateDocMeta(
  actor: Actor,
  bookId: unknown,
  docId: unknown,
  input: { title?: unknown; truthLabel?: unknown; folderId?: unknown },
): Promise<void> {
  await withBook(actor, bookId, "library.doc.meta", async (tx, owned) => {
    const d = await childIn(tx, researchDoc, owned.id, docId);
    const set: Partial<typeof researchDoc.$inferInsert> = {};
    if (input.title !== undefined) set.title = DocTitle.parse(input.title);
    if (input.truthLabel !== undefined) {
      const label = typeof input.truthLabel === "string" ? input.truthLabel.trim() : "";
      if (label && label !== d.truthLabel && !owned.truthLabels.includes(label))
        throw new BookValidationError("Pick one of the book's truth labels.", "truthLabel");
      set.truthLabel = label || null;
    }
    if (input.folderId !== undefined)
      set.folderId = await folderOrTop(tx, owned.id, input.folderId);
    if (Object.keys(set).length === 0) return;
    await tx
      .update(researchDoc)
      .set({ ...set, updatedAt: dbNow() })
      .where(eq(researchDoc.id, d.id));
    libraryLog().info(
      {
        event: input.folderId !== undefined ? "research.doc.moved" : "research.doc.updated",
        userId: actor.userId,
        bookId: owned.id,
        docId: d.id,
        fields: Object.keys(set),
      },
      "document updated",
    );
  });
}

/** Deletes a document; its file (if any) is removed from storage after the commit. */
export async function deleteDoc(actor: Actor, bookId: unknown, docId: unknown): Promise<void> {
  const fileKey = await withBook(actor, bookId, "library.doc.delete", async (tx, owned) => {
    const d = await childIn(tx, researchDoc, owned.id, docId);
    await tx.delete(researchDoc).where(eq(researchDoc.id, d.id));
    libraryLog().info(
      {
        event: "research.doc.deleted",
        userId: actor.userId,
        bookId: owned.id,
        docId: d.id,
        kind: d.kind,
      },
      "document deleted",
    );
    return d.fileKey;
  });
  if (fileKey) await removeStoredFile(fileKey);
}
