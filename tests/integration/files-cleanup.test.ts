import { readFile } from "node:fs/promises";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deleteAccount } from "@/server/account/account";
import { getActor } from "@/server/auth/actor";
import { deleteBook } from "@/server/books/books";
import { registerBooksPurge } from "@/server/books/purge";
import { purgeBookFiles, sweepOrphanFiles } from "@/server/library/files";
import { deleteDoc } from "@/server/library/research";
import { uploadResearchFile } from "@/server/library/uploads";
import { clearPurgeStepsForTests, runPurge } from "@/server/jobs/purge";
import { closeQueue } from "@/server/jobs/queue";
import { getStorage } from "@/server/storage";
import { researchKey, userPrefix } from "@/server/storage/keys";
import { captureLogs } from "../helpers";
import { signIn } from "./auth-helpers";
import { makeAuthor, makeBook, resetBooks } from "./book-helpers";

const pdf = () => readFile("tests/fixtures/files/sample.pdf").then((b) => new Uint8Array(b));
const filesOf = (userId: string) => getStorage().list(userPrefix(userId));

afterAll(async () => {
  clearPurgeStepsForTests();
  await closeQueue();
});

describe("research-library: Deleting documents and folders removes files", () => {
  beforeEach(resetBooks);

  it("Delete an uploaded document: its file goes too", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: doc } = await uploadResearchFile(a, id, { bytes: await pdf(), fileName: "x.pdf" });
    expect(await filesOf(a.userId)).toHaveLength(1);
    await deleteDoc(a, id, doc);
    expect(await filesOf(a.userId)).toEqual([]);
  });

  it("Delete the book: the purge job removes every file of it, not of other books", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a, "Gone");
    const keep = await makeBook(a, "Kept");
    await uploadResearchFile(a, id, { bytes: await pdf(), fileName: "a.pdf" });
    await uploadResearchFile(a, id, { bytes: await pdf(), fileName: "b.pdf" });
    await uploadResearchFile(a, keep, { bytes: await pdf(), fileName: "c.pdf" });
    await deleteBook(a, id, "Gone"); // queues library.files.purge
    const { lines } = captureLogs();
    expect(await purgeBookFiles(a.userId, id)).toBe(2); // what the worker runs
    expect(await filesOf(a.userId)).toHaveLength(1);
    expect(lines.find((l) => l.event === "library.files.purge")).toMatchObject({
      prefix: "book",
      deleted: 2,
    });
  });

  it("Account deletion: the files purge step removes every file of the author", async () => {
    const { headers } = await signIn(`files-${crypto.randomUUID()}@example.com`);
    const me = await getActor(headers);
    const id = await makeBook(me);
    await uploadResearchFile(me, id, { bytes: await pdf(), fileName: "a.pdf" });
    expect((await deleteAccount(headers, "DELETE")).ok).toBe(true);
    clearPurgeStepsForTests();
    registerBooksPurge();
    await runPurge(me.userId);
    expect(await filesOf(me.userId)).toEqual([]);
  });

  it("Orphan sweep removes only files whose document is gone", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: live } = await uploadResearchFile(a, id, {
      bytes: await pdf(),
      fileName: "live.pdf",
    });
    const orphan = researchKey(a.userId, id, crypto.randomUUID());
    await getStorage().put(orphan, await pdf(), "application/pdf");
    const { lines } = captureLogs();
    const result = await sweepOrphanFiles(1); // one key per page exercises paging
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    const left = await filesOf(a.userId);
    expect(left).toEqual([researchKey(a.userId, id, live)]);
    expect(lines.find((l) => l.event === "library.files.sweep")).toMatchObject({
      deleted: result.deleted,
    });
  });
});
