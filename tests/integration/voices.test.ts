import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { BookValidationError, Conflict } from "@/server/books/core";
import { addLanguage, removeLanguage } from "@/server/books/languages";
import { createChapter, removeChapter } from "@/server/books/structure";
import { deleteBook, getBookHeader } from "@/server/books/books";
import { createEntry } from "@/server/library/characters";
import { setChapterVoice } from "@/server/voices/chapter-style";
import { saveVersion, voiceHistory } from "@/server/voices/versions";
import {
  createVoice,
  deleteVoice,
  getVoice,
  listOp,
  listVoices,
  setDimension,
  setProfile,
  setText,
} from "@/server/voices/voices";
import { getDb } from "@/server/db/client";
import { voice } from "@/server/db/schema";
import { VOICE_LIMITS, emptyContent } from "@/shared/voice";
import { captureLogs } from "../helpers";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";

const dim = (base: number, min: number, max: number, note = "") => ({ base, min, max, note });
const rule = (title: string) => ({ title, why: "why", do: "do", dont: "dont" });

let alice: Actor;
let book: string;

async function narrator(code = "NARR-KING") {
  return (await createVoice(alice, book, { code, type: "narrator", name: "Narrator King" })).id;
}
const ver = async (id: string) => (await getVoice(alice, book, id)).voice.version;

beforeEach(async () => {
  await resetBooks();
  alice = await makeAuthor("Alice");
  book = await makeBook(alice);
});

describe("voices: Voice identity", () => {
  it("Create a narrator: listed as draft, with no version yet", async () => {
    const id = await narrator();
    expect(await listVoices(alice, book)).toEqual([
      { id, code: "NARR-KING", type: "narrator", name: "Narrator King", status: "draft" },
    ]);
    const page = await getVoice(alice, book, id);
    expect(page.latest).toBeNull();
    expect(page.changed).toBe(true);
    expect(page.voice.content).toEqual(emptyContent());
  });

  it("Id does not match the type", async () => {
    const err = await rejects(
      () =>
        createVoice(alice, book, { code: "LUZIA-SPEECH", type: "character-speech", name: "Luzia" }),
      BookValidationError,
    );
    expect(err.message).toContain("CHAR-LUZIA-SPEECH");
    await rejects(
      () => createVoice(alice, book, { code: "narr king", type: "narrator", name: "x" }),
      BookValidationError,
    );
    expect(await listVoices(alice, book)).toEqual([]);
  });

  it("Duplicate id", async () => {
    await narrator();
    const err = await rejects(() => narrator(), BookValidationError);
    expect(err.message).toMatch(/already has a voice with that id/);
  });

  it("Copy a voice: same content, draft, no versions; the original is unchanged", async () => {
    const id = await narrator();
    await setDimension(alice, book, id, await ver(id), 1, dim(4, 3, 5, "close"));
    await listOp(alice, book, id, await ver(id), {
      list: "rules.voice",
      op: "add",
      item: rule("Short"),
    });
    await saveVersion(alice, book, id, { changeLog: "first" });
    const copy = (
      await createVoice(alice, book, {
        code: "NARR-KING-2",
        type: "narrator",
        name: "Copy",
        copyOf: id,
      })
    ).id;
    const [a, b] = await Promise.all([getVoice(alice, book, id), getVoice(alice, book, copy)]);
    expect(b.voice.content).toEqual(a.voice.content);
    expect(b.voice.status).toBe("draft");
    expect(b.latest).toBeNull();
    expect(a.latest?.minor).toBe(1);
  });

  it("Edit the profile: status, tag, who and when", async () => {
    const id = await narrator();
    await setProfile(alice, book, id, await ver(id), {
      status: "active",
      whoWhen: "The king, telling it",
      tags: {
        narrativePerson: "1st",
        addressedTo: "the reader",
        form: "spoken telling",
        literacy: "",
        language: "EN",
      },
    });
    const page = await getVoice(alice, book, id);
    expect(page.voice.status).toBe("active");
    expect(page.voice.content.tags.form).toBe("spoken telling");
    expect(page.voice.content.whoWhen).toBe("The king, telling it");
    await rejects(
      async () =>
        setProfile(alice, book, id, await ver(id), {
          tags: { narrativePerson: "4th", addressedTo: "", form: "", literacy: "", language: "" },
        }),
      ZodError,
    );
  });

  it("refuses more than 50 voices", async () => {
    await getDb()
      .insert(voice)
      .values(
        Array.from({ length: VOICE_LIMITS.voicesPerBook }, (_, i) => ({
          bookId: book,
          code: `NARR-X${i}`,
          type: "narrator" as const,
          name: "x",
          content: emptyContent(),
          contentHash: "h",
        })),
      );
    const err = await rejects(() => narrator(), BookValidationError);
    expect(err.message).toMatch(/At most 50 voices/);
  });
});

describe("voices: Thirty-one dimensions", () => {
  it("Set a dimension, and refuse a base outside the range", async () => {
    const id = await narrator();
    await setDimension(alice, book, id, await ver(id), 1, dim(4, 3, 5, "close on Luzia"));
    expect((await getVoice(alice, book, id)).voice.content.dims[0]).toEqual(
      dim(4, 3, 5, "close on Luzia"),
    );
    await rejects(
      async () => setDimension(alice, book, id, await ver(id), 1, dim(2, 3, 5)),
      ZodError,
    );
    await rejects(
      async () => setDimension(alice, book, id, await ver(id), 32, dim(2, 1, 3)),
      ZodError,
    );
    expect((await getVoice(alice, book, id)).voice.content.dims[0]?.base).toBe(4);
    await setDimension(alice, book, id, await ver(id), 1, null);
    expect((await getVoice(alice, book, id)).voice.content.dims[0]).toBeNull();
  });
});

describe("voices: Rule sets, references, texture", () => {
  it("Add and reorder rules", async () => {
    const id = await narrator();
    await listOp(alice, book, id, await ver(id), {
      list: "rules.voice",
      op: "add",
      item: rule("First"),
    });
    await listOp(alice, book, id, await ver(id), {
      list: "rules.voice",
      op: "add",
      item: rule("Second"),
    });
    await listOp(alice, book, id, await ver(id), { list: "rules.voice", op: "up", index: 1 });
    let rules = (await getVoice(alice, book, id)).voice.content.rules.voice;
    expect(rules.map((r) => r.title)).toEqual(["Second", "First"]);
    await listOp(alice, book, id, await ver(id), {
      list: "rules.voice",
      op: "update",
      index: 0,
      item: rule("Second, edited"),
    });
    await listOp(alice, book, id, await ver(id), { list: "rules.voice", op: "remove", index: 1 });
    rules = (await getVoice(alice, book, id)).voice.content.rules.voice;
    expect(rules.map((r) => r.title)).toEqual(["Second, edited"]);
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), { list: "rules.voice", op: "remove", index: 5 }),
      BookValidationError,
    );
  });

  it("refuses a 21st rule in a set", async () => {
    const id = await narrator();
    const v = await getDb().select().from(voice);
    const content = v[0]!.content;
    content.rules.feeling = Array.from({ length: 20 }, (_, i) => rule(`r${i}`));
    await getDb().update(voice).set({ content });
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "rules.feeling",
          op: "add",
          item: rule("x"),
        }),
      ZodError,
    );
  });

  it("Weights that do not add up are kept; Write the texture section", async () => {
    const id = await narrator();
    for (const [name, weight] of [
      ["King", 50],
      ["Hemingway", 30],
    ] as const) {
      await listOp(alice, book, id, await ver(id), {
        list: "references",
        op: "add",
        item: { name, weight, why: "", authorId: null },
      });
    }
    await listOp(alice, book, id, await ver(id), {
      list: "texture.blend",
      op: "add",
      item: { name: "King", weight: 60, why: "", authorId: null },
    });
    for (const cap of [
      "No more than two 'as if' per chapter",
      "One simile per page",
      "No named feelings in peaks",
    ]) {
      await listOp(alice, book, id, await ver(id), { list: "texture.caps", op: "add", item: cap });
    }
    await listOp(alice, book, id, await ver(id), {
      list: "texture.guidance",
      op: "add",
      item: "Surprise: one turn per scene",
    });
    const c = (await getVoice(alice, book, id)).voice.content;
    expect(c.references.map((r) => r.weight)).toEqual([50, 30]);
    expect(c.texture.caps).toHaveLength(3);
    expect(c.texture.guidance).toEqual(["Surprise: one turn per scene"]);
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "references",
          op: "add",
          item: { name: "X", weight: 0, why: "", authorId: null },
        }),
      ZodError,
    );
  });

  it("a reference can't link to another book's Author Library entry", async () => {
    const id = await narrator();
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "references",
          op: "add",
          item: { name: "X", weight: 10, why: "", authorId: crypto.randomUUID() },
        }),
      Error,
    );
  });
});

describe("voices: Language layers", () => {
  it("Offset on an allowed dimension; Offset refused", async () => {
    const id = await narrator();
    await listOp(alice, book, id, await ver(id), {
      list: "layer.offsets",
      lang: "EN",
      op: "add",
      item: { dim: 4, delta: 1, reason: "told aloud" },
    });
    expect((await getVoice(alice, book, id)).voice.content.layers.EN?.offsets).toEqual([
      { dim: 4, delta: 1, reason: "told aloud" },
    ]);
    for (const item of [
      { dim: 4, delta: 2, reason: "x" },
      { dim: 12, delta: 1, reason: "x" },
      { dim: 5, delta: -1, reason: "" },
    ]) {
      await rejects(
        async () =>
          listOp(alice, book, id, await ver(id), {
            list: "layer.offsets",
            lang: "EN",
            op: "add",
            item,
          }),
        ZodError,
      );
    }
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "layer.offsets",
          lang: "EN",
          op: "add",
          item: { dim: 4, delta: -1, reason: "again" },
        }),
      ZodError,
    );
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "layer.offsets",
          lang: "FR",
          op: "add",
          item: { dim: 5, delta: 1, reason: "x" },
        }),
      BookValidationError,
    );
  });

  it("Add a target; Unknown measure or bad range; texts and the reference paragraph", async () => {
    const id = await narrator();
    const target = {
      key: "sentence length: average (words)",
      target: 14.2,
      low: 11,
      high: 17,
      note: "Anchor: King",
    };
    await listOp(alice, book, id, await ver(id), {
      list: "layer.targets",
      lang: "EN",
      op: "add",
      item: target,
    });
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "layer.targets",
          lang: "EN",
          op: "add",
          item: target,
        }),
      ZodError,
    );
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "layer.targets",
          lang: "EN",
          op: "add",
          item: { ...target, key: "sentences per minute" },
        }),
      ZodError,
    );
    await rejects(
      async () =>
        listOp(alice, book, id, await ver(id), {
          list: "layer.targets",
          lang: "EN",
          op: "add",
          item: { ...target, key: "fragments", low: 15 },
        }),
      ZodError,
    );
    await setText(alice, book, id, await ver(id), {
      lang: "EN",
      field: "referenceParagraph",
      value: "The mill ground through the night.",
    });
    await setText(alice, book, id, await ver(id), {
      field: "neighbours",
      value: "NARR-HEMNGY: cooler",
    });
    const c = (await getVoice(alice, book, id)).voice.content;
    expect(c.layers.EN?.targets).toEqual([target]);
    expect(c.layers.EN?.referenceParagraph).toBe("The mill ground through the night.");
    expect(c.neighbours).toBe("NARR-HEMNGY: cooler");
  });

  it("New book language: the voice has no layer for it until written", async () => {
    const id = await narrator();
    await addLanguage(alice, book, { code: "PT-BR", name: "Português" });
    const page = await getVoice(alice, book, id);
    expect(page.languages.map((l) => l.code)).toEqual(["EN", "PT-BR"]);
    expect(page.voice.content.layers["PT-BR"]).toBeUndefined();
  });

  it("book-profile: Remove a language with voice layers (versions keep theirs)", async () => {
    const id = await narrator();
    const pt = await addLanguage(alice, book, { code: "PT-BR", name: "Português" });
    await setText(alice, book, id, await ver(id), {
      lang: "EN",
      field: "vocabulary",
      value: "plain",
    });
    await setText(alice, book, id, await ver(id), {
      lang: "PT-BR",
      field: "vocabulary",
      value: "regional",
    });
    await saveVersion(alice, book, id, { changeLog: "both layers" });
    const logs = captureLogs("info");
    await removeLanguage(alice, book, pt.id);
    const removed = logs.lines.find((l) => l.event === "book.language.removed");
    expect(removed?.voiceLayers).toBe(1);
    const page = await getVoice(alice, book, id);
    expect(Object.keys(page.voice.content.layers)).toEqual(["EN"]);
    expect(page.changed).toBe(true);
    const [v1] = await voiceHistory(alice, book, id);
    expect(v1?.diff.sections).toContain("Language layer: PT-BR");
    expect((await getBookHeader(alice, book)).languages.map((l) => l.code)).toEqual(["EN"]);
  });
});

describe("voices: Voice versions and history", () => {
  it("Save the first version; Nothing to save; Dimension diff; major version", async () => {
    const id = await narrator();
    await setDimension(alice, book, id, await ver(id), 5, dim(2, 1, 3));
    expect(
      await saveVersion(alice, book, id, { changeLog: "First profile from the blend" }),
    ).toMatchObject({ number: "0.1" });
    let page = await getVoice(alice, book, id);
    expect(page.changed).toBe(false);
    expect(page.latest).toMatchObject({ major: 0, minor: 1 });

    const err = await rejects(
      () => saveVersion(alice, book, id, { changeLog: "again" }),
      BookValidationError,
    );
    expect(err.message).toBe("Nothing changed since the last version.");

    await setDimension(alice, book, id, await ver(id), 5, dim(3, 2, 4));
    await listOp(alice, book, id, await ver(id), {
      list: "rules.voice",
      op: "add",
      item: rule("Longer"),
    });
    expect((await getVoice(alice, book, id)).changed).toBe(true);
    await saveVersion(alice, book, id, { changeLog: "Longer sentences" });
    const history = await voiceHistory(alice, book, id);
    expect(history.map((h) => [h.number, h.changeLog])).toEqual([
      ["0.2", "Longer sentences"],
      ["0.1", "First profile from the blend"],
    ]);
    expect(
      history[0]?.diff.dims.map((d) => [d.dimension.number, d.from?.base, d.to?.base]),
    ).toEqual([[5, 2, 3]]);
    expect(history[0]?.diff.sections).toEqual(["Voice rules"]);
    expect(history[1]?.diff.dims.map((d) => d.dimension.number)).toEqual([5]);

    await setText(alice, book, id, await ver(id), {
      field: "openDecisions",
      value: "Who hears it?",
    });
    expect(await saveVersion(alice, book, id, { changeLog: "Settled", major: true })).toMatchObject(
      { number: "1.0" },
    );
    page = await getVoice(alice, book, id);
    expect(page.latest).toMatchObject({ major: 1, minor: 0 });
  });

  it("snapshots are not changed by later edits", async () => {
    const id = await narrator();
    await setText(alice, book, id, await ver(id), { field: "whoWhen", value: "before" });
    await saveVersion(alice, book, id, { changeLog: "v" });
    await setText(alice, book, id, await ver(id), { field: "whoWhen", value: "after" });
    await saveVersion(alice, book, id, { changeLog: "w" });
    const history = await voiceHistory(alice, book, id);
    expect(history[0]?.diff.sections).toEqual(["Profile"]);
  });

  it("Stale edit: the second tab's save is refused and the first is kept", async () => {
    const id = await narrator();
    const v = await ver(id);
    await setText(alice, book, id, v, { field: "whoWhen", value: "first tab" });
    const logs = captureLogs("warn");
    await rejects(
      () => setText(alice, book, id, v, { field: "whoWhen", value: "second tab" }),
      Conflict,
    );
    expect(logs.lines.some((l) => l.event === "voice.conflict")).toBe(true);
    expect((await getVoice(alice, book, id)).voice.content.whoWhen).toBe("first tab");
  });
});

describe("voices: Delete a voice", () => {
  it("Delete a voice in use is refused with the chapter count", async () => {
    const id = await narrator();
    for (const code of ["01", "02"]) {
      const ch = await createChapter(alice, book, { code, titles: { EN: code } });
      await setChapterVoice(alice, book, ch.id, id);
    }
    const err = await rejects(() => deleteVoice(alice, book, id), BookValidationError);
    expect(err.message).toMatch(/2 chapters use this voice/);
    expect(await listVoices(alice, book)).toHaveLength(1);
  });

  it("a chapter removed in the outline does not block deleting its voice", async () => {
    const id = await narrator();
    const ch = await createChapter(alice, book, { code: "01", titles: { EN: "One" } });
    await setChapterVoice(alice, book, ch.id, id);
    await removeChapter(alice, book, ch.id);
    expect((await getVoice(alice, book, id)).usedIn.chapters).toEqual([]);
    await deleteVoice(alice, book, id);
    expect(await listVoices(alice, book)).toEqual([]);
  });

  it("Delete an unused speech voice: the character keeps the code, with no voice", async () => {
    const id = (
      await createVoice(alice, book, {
        code: "CHAR-LUZIA-SPEECH",
        type: "character-speech",
        name: "Luzia",
      })
    ).id;
    await createEntry(alice, book, { name: "Luzia", speechVoiceCode: "CHAR-LUZIA-SPEECH" });
    expect((await getVoice(alice, book, id)).usedIn.characters.map((c) => c.name)).toEqual([
      "Luzia",
    ]);
    await saveVersion(alice, book, id, { changeLog: "v" });
    await deleteVoice(alice, book, id);
    expect(await listVoices(alice, book)).toEqual([]);
  });

  it("a book with voices in use can still be deleted (cascade)", async () => {
    const id = await narrator();
    const ch = await createChapter(alice, book, { code: "01", titles: { EN: "One" } });
    await setChapterVoice(alice, book, ch.id, id);
    await deleteBook(alice, book, "The Crossing");
    expect(await getDb().select().from(voice)).toEqual([]);
  });
});
