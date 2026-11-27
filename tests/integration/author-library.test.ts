import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { BookValidationError } from "@/server/books/core";
import { getDb } from "@/server/db/client";
import { authorLibraryEntry } from "@/server/db/schema";
import {
  createAuthor,
  deleteAuthor,
  getAuthor,
  listAuthors,
  updateAuthor,
} from "@/server/voices/author-library";
import { createVoice, getVoice, listOp } from "@/server/voices/voices";
import { VOICE_LIMITS } from "@/shared/voice";
import { captureLogs } from "../helpers";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";
import { authorInput } from "./voice-helpers";

let alice: Actor;
let book: string;

beforeEach(async () => {
  await resetBooks();
  alice = await makeAuthor("Alice");
  book = await makeBook(alice);
});

describe("author-library: entries", () => {
  it("Empty library", async () => {
    expect(await listAuthors(alice, book)).toEqual([]);
  });

  it("Add an author: listed with its work and how many dimensions it scores", async () => {
    const { id } = await createAuthor(alice, book, authorInput("Stephen King", 18));
    expect(await listAuthors(alice, book)).toEqual([
      { id, name: "Stephen King", work: "The Body", scored: 18 },
    ]);
    const row = await getAuthor(alice, book, id);
    expect(row.scores[0]).toEqual({ score: 3, reason: "why 0" });
    expect(row.portrait).toMatch(/Suits/);
    await updateAuthor(alice, book, id, { ...authorInput("Stephen King", 20), work: "It" });
    expect((await listAuthors(alice, book))[0]).toMatchObject({ work: "It", scored: 20 });
  });

  it("Bad score or duplicate name", async () => {
    await createAuthor(alice, book, authorInput("Stephen King"));
    const bad = authorInput("Other", 1);
    bad.scores[0] = { score: 6, reason: "" };
    await rejects(() => createAuthor(alice, book, bad), ZodError);
    const err = await rejects(
      () => createAuthor(alice, book, authorInput("stephen king")),
      BookValidationError,
    );
    expect(err.message).toMatch(/already has an author with that name/);
    expect(await listAuthors(alice, book)).toHaveLength(1);
  });

  it("refuses the 101st entry", async () => {
    await getDb()
      .insert(authorLibraryEntry)
      .values(
        Array.from({ length: VOICE_LIMITS.authorsPerBook }, (_, i) => ({
          bookId: book,
          ...authorInput(`A${i}`),
        })),
      );
    await rejects(() => createAuthor(alice, book, authorInput("One more")), BookValidationError);
  });

  it("Delete a linked author: voices keep the name and weight, unlinked", async () => {
    const { id } = await createAuthor(alice, book, authorInput("Stephen King"));
    const v = (
      await createVoice(alice, book, { code: "NARR-KING", type: "narrator", name: "King" })
    ).id;
    const ref = { name: "Stephen King", weight: 60, why: "", authorId: id };
    let version = (await getVoice(alice, book, v)).voice.version;
    ({ version } = await listOp(alice, book, v, version, {
      list: "references",
      op: "add",
      item: ref,
    }));
    ({ version } = await listOp(alice, book, v, version, {
      list: "texture.blend",
      op: "add",
      item: ref,
    }));
    await listOp(alice, book, v, version, {
      list: "layer.references",
      lang: "EN",
      op: "add",
      item: ref,
    });
    const logs = captureLogs("info");
    await deleteAuthor(alice, book, id);
    expect(logs.lines.find((l) => l.event === "author.entry.deleted")).toMatchObject({
      linksCleared: 3,
    });
    const c = (await getVoice(alice, book, v)).voice.content;
    const unlinked = { ...ref, authorId: null };
    expect(c.references).toEqual([unlinked]);
    expect(c.texture.blend).toEqual([unlinked]);
    expect(c.layers.EN?.references).toEqual([unlinked]);
  });
});
