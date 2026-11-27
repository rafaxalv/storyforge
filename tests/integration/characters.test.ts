import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import { BookValidationError, Conflict } from "@/server/books/core";
import { createChapter, removeChapter } from "@/server/books/structure";
import {
  createEntry,
  createGroup,
  deleteGroup,
  getBibleIndex,
  getBibleIntro,
  getEntry,
  moveEntry,
  moveGroup,
  saveBibleIntro,
  saveEntryBody,
  updateEntry,
} from "@/server/library/characters";
import { createFact, listFacts } from "@/server/library/continuity";
import { getDb } from "@/server/db/client";
import { character } from "@/server/db/schema";
import { plainText } from "@/shared/rich-text";
import { captureLogs } from "../helpers";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";

const bullets = (...items: string[]) => ({
  type: "doc",
  content: [
    {
      type: "bulletList",
      content: items.map((i) => ({
        type: "listItem",
        content: [{ type: "paragraph", content: [{ type: "text", text: i }] }],
      })),
    },
  ],
});

describe("character-bible: Bible intro and groups", () => {
  beforeEach(resetBooks);

  it("intro starts empty at version 0 and is versioned", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    expect((await getBibleIntro(a, id)).version).toBe(0);
    expect(await saveBibleIntro(a, id, bullets("No heroes, no villains."), 0)).toEqual({
      version: 1,
    });
    await rejects(() => saveBibleIntro(a, id, bullets("x"), 0), Conflict);
    expect(await saveBibleIntro(a, id, bullets("Chance, not morals."), 1)).toEqual({ version: 2 });
    expect(plainText((await getBibleIntro(a, id)).body)).toContain("Chance, not morals.");
  });

  it("Groups by stage, in order; reorder", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: fam } = await createGroup(a, id, "Benedito and his family");
    const { id: war } = await createGroup(a, id, "Before the war");
    await createEntry(a, id, { name: "Luzia", groupId: fam });
    expect((await getBibleIndex(a, id)).groups.map((g) => g.title)).toEqual([
      "Benedito and his family",
      "Before the war",
    ]);
    await moveGroup(a, id, war, "up");
    expect((await getBibleIndex(a, id)).groups.map((g) => g.id)).toEqual([war, fam]);
  });

  it("Delete a group with entries: entries go to No group", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: g } = await createGroup(a, id, "Before the war");
    for (const name of ["Coronel Menezes", "Dona Mariana", "Tonico"])
      await createEntry(a, id, { name, groupId: g });
    await createEntry(a, id, { name: "Already ungrouped" });
    await deleteGroup(a, id, g);
    const index = await getBibleIndex(a, id);
    expect(index.groups).toEqual([]);
    expect(index.entries.map((e) => [e.name, e.groupId])).toEqual([
      ["Already ungrouped", null],
      ["Coronel Menezes", null],
      ["Dona Mariana", null],
      ["Tonico", null],
    ]);
  });
});

describe("character-bible: Character entries", () => {
  beforeEach(resetBooks);

  it("Add a character with voice code, chapters and bullets", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const ch = await Promise.all(
      ["01", "02", "INT"].map((code) => createChapter(a, id, { code, titles: { EN: code } })),
    );
    const { id: fam } = await createGroup(a, id, "Benedito and his family");
    const { lines } = captureLogs();
    const { id: luzia } = await createEntry(a, id, {
      name: "Luzia",
      groupId: fam,
      speechVoiceCode: "CHAR-LUZIA-SPEECH",
      chapterIds: ch.map((c) => c.id),
    });
    await saveEntryBody(
      a,
      id,
      luzia,
      bullets("Healer, midwife and singer.", "Trusts the orixás and luck."),
      1,
    );
    const e = await getEntry(a, id, luzia);
    expect(e).toMatchObject({
      name: "Luzia",
      kind: "character",
      groupId: fam,
      speechVoiceCode: "CHAR-LUZIA-SPEECH",
    });
    expect(e.chapters.map((c) => c.code)).toEqual(["01", "02", "INT"]);
    expect(plainText(e.body)).toContain("Trusts the orixás");
    expect(JSON.stringify(lines)).not.toContain("Luzia");
  });

  it("kinds: group entries and notes", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await createEntry(a, id, { name: "Comrades and the other side", kind: "group" });
    await createEntry(a, id, { name: "Themes", kind: "note" });
    expect((await getBibleIndex(a, id)).entries.map((e) => e.kind)).toEqual(["group", "note"]);
    await rejects(() => createEntry(a, id, { name: "X", kind: "villain" }), ZodError);
  });

  it("Names by stage, in order; at most 12", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: e } = await createEntry(a, id, {
      name: "Benedito",
      stageNames: [
        { stage: "ch. 1–3", name: "the menino" },
        { stage: "ch. 4–9", name: "the soldier" },
      ],
    });
    expect((await getEntry(a, id, e)).stageNames.map((s) => s.name)).toEqual([
      "the menino",
      "the soldier",
    ]);
    const many = Array.from({ length: 13 }, (_, i) => ({ stage: `s${i}`, name: `n${i}` }));
    await rejects(() => updateEntry(a, id, e, { stageNames: many }), ZodError);
  });

  it("Pointer to a removed chapter stays, shown as removed; foreign chapters refused", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: c1 } = await createChapter(a, id, { code: "01", titles: { EN: "One" } });
    const { id: e } = await createEntry(a, id, { name: "Luzia", chapterIds: [c1] });
    await removeChapter(a, id, c1);
    expect((await getEntry(a, id, e)).chapters).toEqual([{ id: c1, code: "01", removed: true }]);
    const other = await makeBook(a, "Other");
    const { id: foreign } = await createChapter(a, other, { code: "01", titles: { EN: "X" } });
    await rejects(() => updateEntry(a, id, e, { chapterIds: [foreign] }), BookValidationError);
  });

  it("Invalid voice code; empty code means none", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await rejects(
      () => createEntry(a, id, { name: "Luzia", speechVoiceCode: "luzia speech" }),
      ZodError,
    );
    const { id: e } = await createEntry(a, id, { name: "Luzia", speechVoiceCode: "" });
    expect((await getEntry(a, id, e)).speechVoiceCode).toBeNull();
  });

  it("body is versioned; moving within a group; moving to another group appends", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: g } = await createGroup(a, id, "G");
    const { id: e1 } = await createEntry(a, id, { name: "A", groupId: g });
    const { id: e2 } = await createEntry(a, id, { name: "B", groupId: g });
    await saveEntryBody(a, id, e1, bullets("x"), 1);
    await rejects(() => saveEntryBody(a, id, e1, bullets("y"), 1), Conflict);
    await moveEntry(a, id, e2, "up");
    expect((await getBibleIndex(a, id)).entries.map((e) => e.name)).toEqual(["B", "A"]);
    await updateEntry(a, id, e2, { groupId: "" });
    const rows = await getDb()
      .select({ name: character.name, groupId: character.groupId, position: character.position })
      .from(character);
    expect(rows.find((r) => r.name === "A")).toMatchObject({ groupId: g, position: 0 });
    expect(rows.find((r) => r.name === "B")).toMatchObject({ groupId: null, position: 0 });
  });
});

describe("character-bible: Continuity record", () => {
  beforeEach(resetBooks);

  it("Add a fact and see it on the character", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: luzia } = await createEntry(a, id, { name: "Luzia" });
    const { lines } = captureLogs();
    await createFact(a, id, {
      category: "character",
      text: "Luzia's Yoruba name is never given",
      paragraphRefs: "01.003, 01.017",
      characterId: luzia,
    });
    const facts = await listFacts(a, id);
    expect(facts).toEqual([
      expect.objectContaining({
        category: "character",
        paragraphRefs: ["01.003", "01.017"],
        characterName: "Luzia",
      }),
    ]);
    expect((await listFacts(a, id, { characterId: luzia })).length).toBe(1);
    expect(lines.find((l) => l.event === "continuity.fact.created")).toMatchObject({
      category: "character",
      refs: 2,
    });
    expect(JSON.stringify(lines)).not.toContain("Yoruba");
  });

  it("Bad paragraph reference", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    for (const refs of ["3.14", "03-014", ["01.003", "nope"]])
      await rejects(
        () => createFact(a, id, { category: "place", text: "x", paragraphRefs: refs }),
        ZodError,
      );
    await createFact(a, id, {
      category: "place",
      text: "x",
      paragraphRefs: ["INT.002", "03.014a", "00.001"],
    });
  });

  it("Filter by category; listed by category, oldest first", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await createFact(a, id, { category: "money", text: "m1" });
    await createFact(a, id, { category: "place", text: "p1" });
    await createFact(a, id, { category: "money", text: "m2" });
    expect((await listFacts(a, id)).map((f) => f.text)).toEqual(["p1", "m1", "m2"]);
    expect((await listFacts(a, id, { category: "money" })).map((f) => f.text)).toEqual([
      "m1",
      "m2",
    ]);
  });
});
