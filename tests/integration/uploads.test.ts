import { readFile } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getActor } from "@/server/auth/actor";
import { getDb } from "@/server/db/client";
import { researchDoc } from "@/server/db/schema";
import { getDoc, getResearchIndex } from "@/server/library/research";
import { UploadRefused, uploadResearchFile } from "@/server/library/uploads";
import { getStorage, resetStorageForTests } from "@/server/storage";
import { captureLogs } from "../helpers";
import { resetAuthTables, twoUsers } from "./auth-helpers";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";
import { createFolder } from "@/server/library/research";
import { GET as fileRoute } from "@/app/api/books/[bookId]/files/[docId]/route";
import { POST as uploadRoute } from "@/app/api/books/[bookId]/research/files/route";

const fixture = (name: string) =>
  readFile(`tests/fixtures/files/${name}`).then((b) => new Uint8Array(b));

// Route handlers read the session through next/headers; tests hand it the request's headers.
const headerStore = vi.hoisted(() => ({ current: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => headerStore.current }));

describe("research-library: Uploaded research files", () => {
  beforeEach(resetBooks);

  it("Upload a PDF into a folder; title from the file name; stored under an id key", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: f } = await createFolder(a, id, { name: "sources" });
    const { lines } = captureLogs();
    const { id: doc } = await uploadResearchFile(a, id, {
      bytes: await fixture("sample.pdf"),
      fileName: "borba-garajo-8.pdf",
      folderId: f,
    });
    expect(await getDoc(a, id, doc)).toMatchObject({
      title: "borba-garajo-8",
      kind: "pdf",
      folderId: f,
      fileName: "borba-garajo-8.pdf",
      contentType: "application/pdf",
      sizeBytes: 303,
    });
    const [row] = await getDb().select().from(researchDoc).where(eq(researchDoc.id, doc));
    expect(row?.fileKey).toBe(`u/${a.userId}/b/${id}/research/${doc}`);
    expect(await getStorage().get(row?.fileKey ?? "")).toMatchObject({ size: 303 });
    expect(lines.find((l) => l.event === "research.upload.accepted")).toMatchObject({
      type: "pdf",
      bytes: 303,
    });
    expect(JSON.stringify(lines)).not.toContain("borba-garajo");
  });

  it("an image keeps its sniffed type, whatever its name says", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: doc } = await uploadResearchFile(a, id, {
      bytes: await fixture("sample.png"),
      fileName: "photo.jpg",
    });
    expect(await getDoc(a, id, doc)).toMatchObject({ kind: "image", contentType: "image/png" });
  });

  it("Wrong type: SVG, HTML renamed to .pdf, executable; nothing stored", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { lines } = captureLogs();
    for (const [name, bytes] of [
      ["evil.svg", await fixture("evil.svg")],
      ["evil.pdf", await fixture("evil-html.pdf")],
      ["tool.jpg", new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0])],
    ] as const) {
      const err = await rejects(
        () => uploadResearchFile(a, id, { bytes, fileName: name }),
        UploadRefused,
      );
      expect(err.reason).toBe("type");
      expect(err.message).toContain("PDF");
    }
    expect((await getResearchIndex(a, id)).docs).toEqual([]);
    expect(await getStorage().list(`u/${a.userId}/`)).toEqual([]);
    expect(lines.filter((l) => l.event === "research.upload.refused").map((l) => l.reason)).toEqual(
      ["type", "type", "type"],
    );
  });

  it("Too large", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const big = new Uint8Array(11 * 1024 * 1024);
    big.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const err = await rejects(
      () => uploadResearchFile(a, id, { bytes: big, fileName: "big.png" }),
      UploadRefused,
    );
    expect(err.reason).toBe("size");
    const huge = new Uint8Array(26 * 1024 * 1024);
    huge.set(new TextEncoder().encode("%PDF-"));
    expect(
      (
        await rejects(
          () => uploadResearchFile(a, id, { bytes: huge, fileName: "x.pdf" }),
          UploadRefused,
        )
      ).reason,
    ).toBe("size");
  });

  it("Over quota (counted across all the author's books)", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const other = await makeBook(a, "Other");
    await getDb()
      .insert(researchDoc)
      .values({
        bookId: other,
        ownerId: a.userId,
        title: "big",
        kind: "pdf",
        fileKey: `u/${a.userId}/b/${other}/research/${crypto.randomUUID()}`,
        contentType: "application/pdf",
        sizeBytes: 1024 * 1024 * 1024 - 100,
        position: 0,
      });
    const err = await rejects(
      async () =>
        uploadResearchFile(a, id, { bytes: await fixture("sample.pdf"), fileName: "x.pdf" }),
      UploadRefused,
    );
    expect(err.reason).toBe("quota");
  });

  it("rate limit: 30 uploads per 10 minutes", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await getDb()
      .insert(researchDoc)
      .values(
        Array.from({ length: 30 }, () => ({
          bookId: id,
          ownerId: a.userId,
          title: "x",
          kind: "image" as const,
          fileKey: `u/${a.userId}/b/${id}/research/${crypto.randomUUID()}`,
          contentType: "image/png",
          sizeBytes: 10,
          position: 0,
        })),
      );
    const err = await rejects(
      async () =>
        uploadResearchFile(a, id, { bytes: await fixture("sample.png"), fileName: "x.png" }),
      UploadRefused,
    );
    expect(err.reason).toBe("rate");
  });

  it("a storage failure leaves no document", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const storage = getStorage();
    const put = vi.spyOn(storage, "put").mockRejectedValueOnce(new Error("disk full"));
    await expect(
      uploadResearchFile(a, id, { bytes: await fixture("sample.pdf"), fileName: "x.pdf" }),
    ).rejects.toThrow("could not be stored");
    put.mockRestore();
    expect((await getResearchIndex(a, id)).docs).toEqual([]);
  });
});

describe("research-library: Uploaded files are private (routes)", () => {
  let users: Awaited<ReturnType<typeof twoUsers>>;
  let bookId = "";
  let docId = "";

  beforeAll(async () => {
    await resetAuthTables();
    resetStorageForTests();
    users = await twoUsers();
    const alice = await getActor(users.alice);
    bookId = await makeBook(alice, "Private");
  });
  afterAll(() => {
    headerStore.current = new Headers();
  });

  const upload = async (
    who: Headers,
    file: Uint8Array,
    name: string,
    accept = "application/json",
  ) => {
    headerStore.current = who;
    const form = new FormData();
    form.set("file", new File([Buffer.from(file)], name));
    return uploadRoute(
      new Request(`http://localhost/api/books/${bookId}/research/files`, {
        method: "POST",
        body: form,
        headers: { accept },
      }),
      { params: Promise.resolve({ bookId }) },
    );
  };
  const fetchFile = (who: Headers, id = docId, query = "") => {
    headerStore.current = who;
    return fileRoute(new Request(`http://localhost/api/books/${bookId}/files/${id}${query}`), {
      params: Promise.resolve({ bookId, docId: id }),
    });
  };

  it("upload route: 201 for the owner, 415 for an SVG, 404 for another author, 401 signed out", async () => {
    const ok = await upload(users.alice, await fixture("sample.pdf"), "São Félix.pdf");
    expect(ok.status).toBe(201);
    docId = ((await ok.json()) as { id: string }).id;
    expect((await upload(users.alice, await fixture("evil.svg"), "x.svg")).status).toBe(415);
    expect((await upload(users.bob, await fixture("sample.pdf"), "x.pdf")).status).toBe(404);
    expect((await upload(new Headers(), await fixture("sample.pdf"), "x.pdf")).status).toBe(401);
    const html = await upload(users.alice, await fixture("sample.png"), "p.png", "text/html");
    expect(html.status).toBe(303);
    expect(html.headers.get("location")).toMatch(
      new RegExp(`/books/${bookId}/library/research\\?sel=`),
    );
  });

  it("Owner opens a file: type, nosniff, no-store, safe name", async () => {
    const res = await fetchFile(users.alice);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-disposition")).toBe(
      `inline; filename="Sao Felix.pdf"; filename*=UTF-8''S%C3%A3o%20F%C3%A9lix.pdf`,
    );
    expect(
      Buffer.from(await res.arrayBuffer())
        .subarray(0, 5)
        .toString(),
    ).toBe("%PDF-");
    const dl = await fetchFile(users.alice, docId, "?download=1");
    expect(dl.headers.get("content-disposition")).toMatch(/^attachment;/);
    await dl.arrayBuffer();
  });

  it("images get a CSP that runs nothing", async () => {
    const res = await upload(users.alice, await fixture("sample.png"), "p.png");
    const { id } = (await res.json()) as { id: string };
    const img = await fetchFile(users.alice, id);
    expect(img.headers.get("content-security-policy")).toBe(
      "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    );
    await img.arrayBuffer();
  });

  it("Others cannot: another author and malformed ids get 404, signed out 401", async () => {
    expect((await fetchFile(users.bob)).status).toBe(404);
    expect((await fetchFile(users.alice, "not-a-uuid")).status).toBe(404);
    expect((await fetchFile(users.alice, crypto.randomUUID())).status).toBe(404);
    expect((await fetchFile(new Headers())).status).toBe(401);
  });
});
