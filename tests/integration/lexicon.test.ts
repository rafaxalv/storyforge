import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import { getBookHeader } from "@/server/books/books";
import { BookValidationError } from "@/server/books/core";
import { addLanguage, removeLanguage } from "@/server/books/languages";
import {
  createLexiconEntry,
  deleteLexiconEntry,
  lexiconNote,
  listLexicon,
  updateLexiconEntry,
} from "@/server/library/lexicon";
import { suggestKey } from "@/shared/id-scheme";
import { captureLogs } from "../helpers";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";

describe("bilingual-lexicon", () => {
  beforeEach(resetBooks);

  it("Add an entry", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await addLanguage(a, id, { code: "PT-BR", name: "Português" });
    const { lines } = captureLogs();
    await createLexiconEntry(a, id, {
      key: "senzala",
      word: "senzala",
      originLanguage: "PT",
      notes: { EN: "The slave quarters of a Brazilian estate.", "PT-BR": "" },
      usedBy: "NARR-MAIN",
    });
    const [e] = await listLexicon(a, id);
    expect(e).toMatchObject({
      key: "senzala",
      kind: "word",
      notes: { EN: "The slave quarters of a Brazilian estate." },
    });
    expect(e?.notes["PT-BR"]).toBeUndefined();
    expect(JSON.stringify(lines)).not.toContain("slave quarters");
  });

  it("Suggested key", () => {
    expect(suggestKey("Sinhô / Sinhá")).toBe("sinho-sinha");
  });

  it("Invalid or duplicate key; notes only in book languages", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await createLexiconEntry(a, id, { key: "capitao-do-mato", word: "capitão do mato" });
    await rejects(() => createLexiconEntry(a, id, { key: "capitão", word: "x" }), ZodError);
    await rejects(
      () => createLexiconEntry(a, id, { key: "capitao-do-mato", word: "x" }),
      BookValidationError,
    );
    await rejects(
      () => createLexiconEntry(a, id, { key: "x", word: "x", notes: { FR: "note" } }),
      BookValidationError,
    );
    await rejects(
      () => createLexiconEntry(a, id, { key: "y", word: "y", notes: { EN: "n".repeat(2001) } }),
      BookValidationError,
    );
  });

  it("Search over keys and words; sorted by key; sayings kept apart by kind", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await createLexiconEntry(a, id, { key: "cachaca", word: "cachaça" });
    await createLexiconEntry(a, id, { key: "senzala", word: "senzala" });
    await createLexiconEntry(a, id, {
      key: "esta-e-uma-casa-seria",
      word: "Esta é uma casa séria",
      kind: "saying",
    });
    expect((await listLexicon(a, id, "cach")).map((e) => e.key)).toEqual(["cachaca"]);
    expect((await listLexicon(a, id, "%")).map((e) => e.key)).toEqual([]);
    expect((await listLexicon(a, id)).map((e) => [e.key, e.kind])).toEqual([
      ["cachaca", "word"],
      ["esta-e-uma-casa-seria", "saying"],
      ["senzala", "word"],
    ]);
  });

  it("Note in a language; Unknown key", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await addLanguage(a, id, { code: "PT-BR", name: "Português" });
    await createLexiconEntry(a, id, {
      key: "senzala",
      word: "senzala",
      notes: { EN: "The slave quarters of a Brazilian estate." },
    });
    expect(await lexiconNote(a, id, "senzala", "EN")).toMatchObject({
      found: true,
      note: "The slave quarters of a Brazilian estate.",
    });
    expect(await lexiconNote(a, id, "senzala", "PT-BR")).toEqual({
      found: false,
      reason: "no-note",
    });
    expect(await lexiconNote(a, id, "no-such-word", "EN")).toEqual({
      found: false,
      reason: "no-entry",
    });
  });

  it("update and delete", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: e } = await createLexiconEntry(a, id, { key: "jornal", word: "jornal" });
    await updateLexiconEntry(a, id, e, {
      key: "jornal",
      word: "jornal",
      notes: { EN: "The daily sum." },
    });
    expect((await listLexicon(a, id))[0]?.notes).toEqual({ EN: "The daily sum." });
    await deleteLexiconEntry(a, id, e);
    expect(await listLexicon(a, id)).toEqual([]);
  });
});

describe("book-profile: Remove a language with lexicon notes", () => {
  beforeEach(resetBooks);

  it("strips that language's terms and notes, keeps the others", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: pt } = await addLanguage(a, id, { code: "PT-BR", name: "Português" });
    await createLexiconEntry(a, id, {
      key: "acosta-nu",
      word: "Acosta Ñu",
      terms: { "PT-BR": "Acosta Ñu" },
      notes: { EN: "The field east of Asunción.", "PT-BR": "Campo de Acosta, em guarani." },
    });
    const { lines } = captureLogs();
    await removeLanguage(a, id, pt);
    expect((await getBookHeader(a, id)).languages.map((l) => l.code)).toEqual(["EN"]);
    const [e] = await listLexicon(a, id);
    expect(e).toMatchObject({ terms: {}, notes: { EN: "The field east of Asunción." } });
    expect(lines.find((l) => l.event === "book.language.removed")).toMatchObject({
      lexiconStripped: 1,
    });
  });
});
