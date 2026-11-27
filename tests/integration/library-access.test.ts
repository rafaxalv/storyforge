import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";
import { getActor, isNotFound, type Actor } from "@/server/auth/actor";
import { createBook } from "@/server/books/books";
import * as characters from "@/server/library/characters";
import * as continuity from "@/server/library/continuity";
import * as lexicon from "@/server/library/lexicon";
import * as research from "@/server/library/research";
import * as scenarios from "@/server/library/scenarios";
import { readResearchFile, uploadResearchFile } from "@/server/library/uploads";
import { captureLogs } from "../helpers";
import { resetAuthTables, twoUsers } from "./auth-helpers";

const doc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }],
};

/**
 * The access pattern for the library: the second author of `twoUsers()` calls every
 * library function with the first author's ids → not found, nothing changes. Child ids
 * from another book of the same author are not found either.
 */
describe("research-library: Another author's library", () => {
  let alice: Actor;
  let bob: Actor;
  let book = "";
  let other = "";
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    await resetAuthTables();
    const users = await twoUsers();
    [alice, bob] = await Promise.all([getActor(users.alice), getActor(users.bob)]);
    const mk = (title: string) =>
      createBook(alice, { title, languageCode: "EN", languageName: "English" });
    book = (await mk("Private")).id;
    other = (await mk("Other")).id;
    ids.folder = (await research.createFolder(alice, book, { name: "f" })).id;
    ids.doc = (await research.createDoc(alice, book, { title: "d", folderId: ids.folder })).id;
    ids.file = (
      await uploadResearchFile(alice, book, {
        bytes: new Uint8Array(await readFile("tests/fixtures/files/sample.pdf")),
        fileName: "s.pdf",
      })
    ).id;
    ids.group = (await characters.createGroup(alice, book, "g")).id;
    ids.entry = (
      await characters.createEntry(alice, book, { name: "Luzia", groupId: ids.group })
    ).id;
    ids.fact = (await continuity.createFact(alice, book, { category: "place", text: "t" })).id;
    ids.base = (await scenarios.createScenario(alice, book, { key: "cachoeira", place: "C" })).id;
    ids.spot = (await scenarios.createSpot(alice, book, ids.base, { key: "quay" })).id;
    ids.row = (await scenarios.addColourRow(alice, book, { label: "r" })).id;
    ids.lex = (
      await lexicon.createLexiconEntry(alice, book, { key: "senzala", word: "senzala" })
    ).id;
  });

  const snapshot = async () =>
    JSON.stringify([
      await research.getResearchIndex(alice, book),
      await research.getDoc(alice, book, ids.doc),
      await characters.getBibleIndex(alice, book),
      await characters.getEntry(alice, book, ids.entry),
      await continuity.listFacts(alice, book),
      await scenarios.getScenario(alice, book, ids.base),
      await scenarios.getColourScript(alice, book),
      await lexicon.listLexicon(alice, book),
    ]);

  type Call = [string, (who: Actor, b: string) => Promise<unknown>];
  const calls: Call[] = [
    ["getResearchIndex", (w, b) => research.getResearchIndex(w, b)],
    ["createFolder", (w, b) => research.createFolder(w, b, { name: "x" })],
    ["renameFolder", (w, b) => research.renameFolder(w, b, ids.folder, "x")],
    ["deleteFolder", (w, b) => research.deleteFolder(w, b, ids.folder)],
    ["createDoc", (w, b) => research.createDoc(w, b, { title: "x" })],
    ["getDoc", (w, b) => research.getDoc(w, b, ids.doc)],
    ["saveDocBody", (w, b) => research.saveDocBody(w, b, ids.doc, doc, 1)],
    ["updateDocMeta", (w, b) => research.updateDocMeta(w, b, ids.doc, { title: "x" })],
    ["deleteDoc", (w, b) => research.deleteDoc(w, b, ids.doc)],
    [
      "upload",
      async (w, b) =>
        uploadResearchFile(w, b, {
          bytes: new Uint8Array(await readFile("tests/fixtures/files/sample.pdf")),
          fileName: "x.pdf",
        }),
    ],
    ["readFile", (w, b) => readResearchFile(w, b, ids.file)],
    ["getBibleIntro", (w, b) => characters.getBibleIntro(w, b)],
    ["saveBibleIntro", (w, b) => characters.saveBibleIntro(w, b, doc, 0)],
    ["createGroup", (w, b) => characters.createGroup(w, b, "x")],
    ["updateGroup", (w, b) => characters.updateGroup(w, b, ids.group, { title: "x" })],
    ["moveGroup", (w, b) => characters.moveGroup(w, b, ids.group, "up")],
    ["deleteGroup", (w, b) => characters.deleteGroup(w, b, ids.group)],
    ["getGroup", (w, b) => characters.getGroup(w, b, ids.group)],
    ["createEntry", (w, b) => characters.createEntry(w, b, { name: "x" })],
    ["getEntry", (w, b) => characters.getEntry(w, b, ids.entry)],
    ["updateEntry", (w, b) => characters.updateEntry(w, b, ids.entry, { name: "x" })],
    ["saveEntryBody", (w, b) => characters.saveEntryBody(w, b, ids.entry, doc, 1)],
    ["moveEntry", (w, b) => characters.moveEntry(w, b, ids.entry, "up")],
    ["deleteEntry", (w, b) => characters.deleteEntry(w, b, ids.entry)],
    ["getBibleIndex", (w, b) => characters.getBibleIndex(w, b)],
    ["createFact", (w, b) => continuity.createFact(w, b, { category: "place", text: "x" })],
    ["updateFact", (w, b) => continuity.updateFact(w, b, ids.fact, { text: "x" })],
    ["deleteFact", (w, b) => continuity.deleteFact(w, b, ids.fact)],
    ["listFacts", (w, b) => continuity.listFacts(w, b)],
    ["createScenario", (w, b) => scenarios.createScenario(w, b, { key: "x", place: "x" })],
    ["updateScenario", (w, b) => scenarios.updateScenario(w, b, ids.base, { place: "x" })],
    [
      "saveScenarioSection",
      (w, b) => scenarios.saveScenarioSection(w, b, ids.base, "body", doc, 1),
    ],
    ["deleteScenario", (w, b) => scenarios.deleteScenario(w, b, ids.base)],
    ["getScenario", (w, b) => scenarios.getScenario(w, b, ids.base)],
    ["listScenarios", (w, b) => scenarios.listScenarios(w, b)],
    ["createSpot", (w, b) => scenarios.createSpot(w, b, ids.base, { key: "x" })],
    ["updateSpot", (w, b) => scenarios.updateSpot(w, b, ids.spot, { key: "x" })],
    ["moveSpot", (w, b) => scenarios.moveSpot(w, b, ids.spot, "down")],
    ["deleteSpot", (w, b) => scenarios.deleteSpot(w, b, ids.spot)],
    ["resolveSpot", (w, b) => scenarios.resolveSpot(w, b, "cachoeira#quay")],
    ["getColourScript", (w, b) => scenarios.getColourScript(w, b)],
    ["saveColourCurve", (w, b) => scenarios.saveColourCurve(w, b, doc, 0)],
    ["addColourRow", (w, b) => scenarios.addColourRow(w, b, { label: "x" })],
    ["updateColourRow", (w, b) => scenarios.updateColourRow(w, b, ids.row, { label: "x" })],
    ["moveColourRow", (w, b) => scenarios.moveColourRow(w, b, ids.row, "up")],
    ["deleteColourRow", (w, b) => scenarios.deleteColourRow(w, b, ids.row)],
    ["createLexiconEntry", (w, b) => lexicon.createLexiconEntry(w, b, { key: "x", word: "x" })],
    [
      "updateLexiconEntry",
      (w, b) => lexicon.updateLexiconEntry(w, b, ids.lex, { key: "x", word: "x" }),
    ],
    ["deleteLexiconEntry", (w, b) => lexicon.deleteLexiconEntry(w, b, ids.lex)],
    ["listLexicon", (w, b) => lexicon.listLexicon(w, b)],
    ["lexiconNote", (w, b) => lexicon.lexiconNote(w, b, "senzala", "EN")],
  ];

  const outcome = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: unknown) => e,
    );

  it("every function answers not found for another author and nothing changes", async () => {
    const before = await snapshot();
    const { lines } = captureLogs();
    for (const [name, call] of calls) {
      expect(isNotFound(await outcome(call(bob, book))), name).toBe(true);
    }
    expect(await snapshot()).toBe(before);
    const denied = lines.filter((l) => l.event === "access.denied");
    expect(denied.length).toBeGreaterThanOrEqual(calls.length);
    expect(JSON.stringify(denied)).not.toMatch(/Luzia|senzala|cachoeira/);
  });

  it("child ids from another book of the same author are not found", async () => {
    const before = await snapshot();
    const childCalls = calls.filter(
      ([name]) =>
        /Folder|Doc|readFile|Group|Entry|Fact|Scenario|Spot|ColourRow|LexiconEntry/.test(name) &&
        !/^(create|add|list|get(ResearchIndex|BibleIndex|ColourScript))/.test(name) &&
        ![
          "createSpot",
          "listScenarios",
          "resolveSpot",
          "lexiconNote",
          "saveBibleIntro",
          "getBibleIntro",
        ].includes(name),
    );
    expect(childCalls.length).toBeGreaterThan(25);
    for (const [name, call] of childCalls) {
      expect(isNotFound(await outcome(call(alice, other))), name).toBe(true);
    }
    // a spot of another book, through the other book's id
    expect(
      isNotFound(await outcome(scenarios.createSpot(alice, other, ids.base, { key: "x" }))),
    ).toBe(true);
    expect(await snapshot()).toBe(before);
  });
});
