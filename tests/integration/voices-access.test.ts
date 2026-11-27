import { beforeAll, describe, expect, it } from "vitest";
import { getActor, isNotFound, type Actor } from "@/server/auth/actor";
import { createBook } from "@/server/books/books";
import { createChapter } from "@/server/books/structure";
import * as authors from "@/server/voices/author-library";
import * as style from "@/server/voices/chapter-style";
import * as versions from "@/server/voices/versions";
import * as voices from "@/server/voices/voices";
import { captureLogs } from "../helpers";
import { resetAuthTables, twoUsers } from "./auth-helpers";
import { authorInput } from "./voice-helpers";

/**
 * The access pattern for voices, chapter writing styles and the Author Library: the second
 * author of `twoUsers()` calls every function with the first author's ids → not found, and
 * nothing changes. Voice, chapter and entry ids from another book of the same author are
 * not found either.
 */
describe("voices: Voices are private to the book's owner", () => {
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
    ids.voice = (
      await voices.createVoice(alice, book, { code: "NARR-KING", type: "narrator", name: "King" })
    ).id;
    await voices.setDimension(alice, book, ids.voice, 1, 8, { base: 3, min: 2, max: 4, note: "" });
    ids.chapter = (await createChapter(alice, book, { code: "01", titles: { EN: "One" } })).id;
    await style.setChapterVoice(alice, book, ids.chapter, ids.voice);
    ids.author = (await authors.createAuthor(alice, book, authorInput("Stephen King"))).id;
    // the other book has its own chapter, so "a voice from another book" can be tried on it
    ids.otherChapter = (
      await createChapter(alice, other, { code: "01", titles: { EN: "One" } })
    ).id;
  });

  const snapshot = async () =>
    JSON.stringify([
      await voices.listVoices(alice, book),
      await voices.getVoice(alice, book, ids.voice),
      await versions.voiceHistory(alice, book, ids.voice),
      await style.getChapterStyle(alice, book, ids.chapter),
      await authors.listAuthors(alice, book),
      await authors.getAuthor(alice, book, ids.author),
    ]);

  const rule = { title: "x", why: "", do: "", dont: "" };
  type Call = [string, (who: Actor, b: string) => Promise<unknown>];
  const calls: Call[] = [
    ["listVoices", (w, b) => voices.listVoices(w, b)],
    [
      "createVoice",
      (w, b) => voices.createVoice(w, b, { code: "NARR-X", type: "narrator", name: "x" }),
    ],
    ["getVoice", (w, b) => voices.getVoice(w, b, ids.voice)],
    ["setProfile", (w, b) => voices.setProfile(w, b, ids.voice, 2, { name: "x" })],
    ["setDimension", (w, b) => voices.setDimension(w, b, ids.voice, 2, 1, null)],
    ["setText", (w, b) => voices.setText(w, b, ids.voice, 2, { field: "whoWhen", value: "x" })],
    [
      "listOp",
      (w, b) => voices.listOp(w, b, ids.voice, 2, { list: "rules.voice", op: "add", item: rule }),
    ],
    ["deleteVoice", (w, b) => voices.deleteVoice(w, b, ids.voice)],
    ["saveVersion", (w, b) => versions.saveVersion(w, b, ids.voice, { changeLog: "x" })],
    ["voiceHistory", (w, b) => versions.voiceHistory(w, b, ids.voice)],
    ["getChapterStyle", (w, b) => style.getChapterStyle(w, b, ids.chapter)],
    ["setChapterVoice", (w, b) => style.setChapterVoice(w, b, ids.chapter, ids.voice)],
    [
      "tuneChapter",
      (w, b) =>
        style.tuneChapter(w, b, ids.chapter, ids.voice, 1, { n: 8, value: 4, override: false }),
    ],
    ["resetTuning", (w, b) => style.resetTuning(w, b, ids.chapter, ids.voice, 1)],
    [
      "setChapterSetting",
      (w, b) => style.setChapterSetting(w, b, ids.chapter, ids.voice, 1, { status: "settled" }),
    ],
    [
      "textureOverrideOp",
      (w, b) =>
        style.textureOverrideOp(w, b, ids.chapter, ids.voice, 1, {
          op: "add",
          item: { key: "fragments", target: 1, low: null, high: null },
        }),
    ],
    ["listAuthors", (w, b) => authors.listAuthors(w, b)],
    ["getAuthor", (w, b) => authors.getAuthor(w, b, ids.author)],
    ["createAuthor", (w, b) => authors.createAuthor(w, b, authorInput("x"))],
    ["updateAuthor", (w, b) => authors.updateAuthor(w, b, ids.author, authorInput("x"))],
    ["deleteAuthor", (w, b) => authors.deleteAuthor(w, b, ids.author)],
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
    expect(JSON.stringify(denied)).not.toMatch(/King|NARR/);
  });

  it("voice, chapter and entry ids from another book are not found", async () => {
    const before = await snapshot();
    const childCalls = calls.filter(([name]) => !/^(list|create)/.test(name));
    expect(childCalls.length).toBeGreaterThan(14);
    for (const [name, call] of childCalls) {
      expect(isNotFound(await outcome(call(alice, other))), name).toBe(true);
    }
    // the owner's own voice, used on a chapter of another book
    expect(
      isNotFound(await outcome(style.setChapterVoice(alice, other, ids.otherChapter, ids.voice))),
    ).toBe(true);
    expect(await snapshot()).toBe(before);
  });
});
