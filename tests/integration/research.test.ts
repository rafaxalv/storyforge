import { eq } from "drizzle-orm";
import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import { updateTruthLabels } from "@/server/books/books";
import { BookValidationError, Conflict } from "@/server/books/core";
import { getDb } from "@/server/db/client";
import { researchDoc } from "@/server/db/schema";
import {
  createDoc,
  createFolder,
  deleteDoc,
  deleteFolder,
  getDoc,
  getResearchIndex,
  renameFolder,
  saveDocBody,
  updateDocMeta,
} from "@/server/library/research";
import { RichTextError, plainText } from "@/shared/rich-text";
import { captureLogs } from "../helpers";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";

const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string, marks?: unknown[]) =>
  marks ? { type: "text", text, marks } : { type: "text", text };
const cell = (type: string, text: string) => ({ type, content: [p(t(text))] });
const richDoc = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [t("Freed slave rights")] },
    {
      type: "table",
      content: [
        { type: "tableRow", content: [cell("tableHeader", "Area"), cell("tableHeader", "Status")] },
        {
          type: "tableRow",
          content: [cell("tableCell", "Proving freedom"), cell("tableCell", "DOCUMENTED")],
        },
        {
          type: "tableRow",
          content: [cell("tableCell", "Citizenship"), cell("tableCell", "DOCUMENTED")],
        },
      ],
    },
    p(
      t("Source", [
        { type: "link", attrs: { href: "https://www.legjur.com/legislacao/htm/lei_00020401871" } },
      ]),
    ),
  ],
};

describe("research-library: Research folders", () => {
  beforeEach(resetBooks);

  it("Nested folders", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: places } = await createFolder(a, id, { name: "places" });
    const { id: corumba } = await createFolder(a, id, { name: "corumba", parentId: places });
    const index = await getResearchIndex(a, id);
    expect(index.folders).toEqual(
      expect.arrayContaining([
        { id: places, parentId: null, name: "places" },
        { id: corumba, parentId: places, name: "corumba" },
      ]),
    );
  });

  it("Duplicate name (case-insensitive) among siblings; same name elsewhere is fine", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: places } = await createFolder(a, id, { name: "places" });
    await rejects(() => createFolder(a, id, { name: "Places" }), BookValidationError);
    await createFolder(a, id, { name: "places", parentId: places });
    const { id: other } = await createFolder(a, id, { name: "other" });
    await rejects(() => renameFolder(a, id, other, "PLACES"), BookValidationError);
    for (const bad of ["", "a/b", "x".repeat(81)])
      await rejects(() => createFolder(a, id, { name: bad }), ZodError);
  });

  it("nesting is limited to 5 levels", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    let parent: string | undefined;
    for (let i = 0; i < 5; i++)
      parent = (await createFolder(a, id, { name: `l${i}`, parentId: parent })).id;
    await rejects(
      () => createFolder(a, id, { name: "too deep", parentId: parent }),
      BookValidationError,
    );
  });

  it("Delete a folder that is not empty", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: f } = await createFolder(a, id, { name: "people" });
    const { id: doc } = await createDoc(a, id, { title: "Pata Seca", folderId: f });
    const { lines } = captureLogs();
    await rejects(() => deleteFolder(a, id, f), BookValidationError);
    expect(lines.find((l) => l.event === "research.folder.delete.refused")).toMatchObject({
      docs: 1,
    });
    await deleteDoc(a, id, doc);
    await deleteFolder(a, id, f);
    expect((await getResearchIndex(a, id)).folders).toEqual([]);
  });
});

describe("research-library: Written research documents", () => {
  beforeEach(resetBooks);

  it("Write and reload: heading, table and link kept", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: doc } = await createDoc(a, id, { title: "Freed slave rights" });
    expect(await saveDocBody(a, id, doc, richDoc, 1)).toEqual({ version: 2 });
    const d = await getDoc(a, id, doc);
    expect(d.body?.content[1]?.type).toBe("table");
    expect(JSON.stringify(d.body)).toContain(
      "https://www.legjur.com/legislacao/htm/lei_00020401871",
    );
    expect(plainText(d.body ?? { type: "doc" })).toContain("Proving freedom");
  });

  it("Unsafe link: refused, stored document unchanged", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: doc } = await createDoc(a, id, { title: "X" });
    for (const href of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>"]) {
      await rejects(
        () =>
          saveDocBody(
            a,
            id,
            doc,
            { type: "doc", content: [p(t("x", [{ type: "link", attrs: { href } }]))] },
            1,
          ),
        RichTextError,
      );
    }
    expect((await getDoc(a, id, doc)).version).toBe(1);
  });

  it("Stale save", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: doc } = await createDoc(a, id, { title: "X" });
    await saveDocBody(a, id, doc, { type: "doc", content: [p(t("tab A"))] }, 1);
    await rejects(
      () => saveDocBody(a, id, doc, { type: "doc", content: [p(t("tab B"))] }, 1),
      Conflict,
    );
    expect(plainText((await getDoc(a, id, doc)).body ?? { type: "doc" })).toBe("tab A");
  });

  it("rename and move between folders", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: f } = await createFolder(a, id, { name: "sources" });
    const { id: doc } = await createDoc(a, id, { title: "Draft" });
    await updateDocMeta(a, id, doc, { title: "Dados gerais", folderId: f });
    expect(await getDoc(a, id, doc)).toMatchObject({ title: "Dados gerais", folderId: f });
    await updateDocMeta(a, id, doc, { folderId: "" });
    expect((await getDoc(a, id, doc)).folderId).toBeNull();
  });

  it("No plans yet: cited-by is empty", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: doc } = await createDoc(a, id, { title: "X" });
    expect((await getDoc(a, id, doc)).citedBy).toEqual([]);
  });

  it("document limit", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await getDb()
      .insert(researchDoc)
      .values(
        Array.from({ length: 2000 }, (_, i) => ({
          bookId: id,
          ownerId: a.userId,
          title: `d${i}`,
          kind: "md" as const,
          body: { type: "doc" as const, content: [{ type: "paragraph" as const }] },
          position: 0,
        })),
      );
    await rejects(() => createDoc(a, id, { title: "one more" }), BookValidationError);
  });
});

describe("research-library: Truth labels on documents", () => {
  beforeEach(resetBooks);

  it("Label a document; only the book's labels", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: doc } = await createDoc(a, id, { title: "X" });
    await updateDocMeta(a, id, doc, { truthLabel: "DOCUMENTED" });
    expect(await getDoc(a, id, doc)).toMatchObject({ truthLabel: "DOCUMENTED", labelInList: true });
    await rejects(() => updateDocMeta(a, id, doc, { truthLabel: "MADE UP" }), BookValidationError);
    await updateDocMeta(a, id, doc, { truthLabel: "" });
    expect((await getDoc(a, id, doc)).truthLabel).toBeNull();
  });

  it("Label removed from the book: kept, marked as no longer in the list", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await updateTruthLabels(a, id, ["RUMOUR", "DOCUMENTED"], 1);
    const { id: doc } = await createDoc(a, id, { title: "X" });
    await updateDocMeta(a, id, doc, { truthLabel: "RUMOUR" });
    await updateTruthLabels(a, id, ["DOCUMENTED"], 2);
    expect(await getDoc(a, id, doc)).toMatchObject({ truthLabel: "RUMOUR", labelInList: false });
    // Saving other fields keeps it
    await updateDocMeta(a, id, doc, { title: "Y", truthLabel: "RUMOUR" });
    expect((await getDoc(a, id, doc)).truthLabel).toBe("RUMOUR");
    const [row] = await getDb().select().from(researchDoc).where(eq(researchDoc.id, doc));
    expect(row?.truthLabel).toBe("RUMOUR");
  });
});
