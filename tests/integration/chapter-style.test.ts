import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/auth/actor";
import { BookValidationError, Conflict } from "@/server/books/core";
import { createChapter } from "@/server/books/structure";
import {
  chapterVoiceCodes,
  getChapterStyle,
  resetTuning,
  setChapterSetting,
  setChapterVoice,
  textureOverrideOp,
  tuneChapter,
} from "@/server/voices/chapter-style";
import { createVoice, getVoice, setDimension } from "@/server/voices/voices";
import { getDb } from "@/server/db/client";
import { captureLogs } from "../helpers";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";

const dim = (base: number, min: number, max: number) => ({ base, min, max, note: "" });

let alice: Actor;
let book: string;
let ch: string;
let king: string;

async function voiceWithDims(code: string) {
  const id = (await createVoice(alice, book, { code, type: "narrator", name: code })).id;
  for (const [n, d] of [
    [8, dim(3, 2, 4)],
    [1, dim(4, 3, 5)],
    [28, dim(3, 2, 4)],
  ] as const) {
    await setDimension(alice, book, id, (await getVoice(alice, book, id)).voice.version, n, d);
  }
  return id;
}
const style = () => getChapterStyle(alice, book, ch);
const sv = async () => (await style()).setting?.version ?? 0;

beforeEach(async () => {
  await resetBooks();
  alice = await makeAuthor("Alice");
  book = await makeBook(alice);
  ch = (await createChapter(alice, book, { code: "01", titles: { EN: "Good Teeth" } })).id;
  king = await voiceWithDims("NARR-KING");
});

describe("chapter-writing-style: Voice in use", () => {
  it("Pick a voice: shown in use with a new to-settle setting, and on the chapter cell", async () => {
    expect((await style()).voice).toBeNull();
    const logs = captureLogs("info");
    await setChapterVoice(alice, book, ch, king);
    expect(logs.lines.find((l) => l.event === "chapter.style.voice.set")).toMatchObject({
      chapterId: ch,
      voiceId: king,
    });
    const s = await style();
    expect(s.voice?.code).toBe("NARR-KING");
    expect(s.setting).toMatchObject({ status: "to_settle", reason: "", tuning: {}, overrides: [] });
    expect((await chapterVoiceCodes(getDb(), book)).get(ch)).toBe("NARR-KING");
  });

  it("Speech voices are not offered and can't be picked", async () => {
    const luzia = (
      await createVoice(alice, book, {
        code: "CHAR-LUZIA-SPEECH",
        type: "character-speech",
        name: "Luzia",
      })
    ).id;
    expect((await style()).options.map((o) => o.code)).toEqual(["NARR-KING"]);
    await rejects(() => setChapterVoice(alice, book, ch, luzia), BookValidationError);
  });

  it("no voice: clears the voice in use", async () => {
    await setChapterVoice(alice, book, ch, king);
    await setChapterVoice(alice, book, ch, null);
    expect((await style()).voice).toBeNull();
  });
});

describe("chapter-writing-style: Settings per voice", () => {
  it("Switch and switch back keeps each voice's settings", async () => {
    const hem = await voiceWithDims("NARR-HEMNGY");
    await setChapterVoice(alice, book, ch, king);
    await tuneChapter(alice, book, ch, king, await sv(), { n: 8, value: 4, override: false });
    await setChapterSetting(alice, book, ch, king, await sv(), { reason: "the market at noon" });
    await setChapterVoice(alice, book, ch, hem);
    expect((await style()).setting?.tuning).toEqual({});
    await setChapterVoice(alice, book, ch, king);
    const s = await style();
    expect(s.setting).toMatchObject({ tuning: { "8": 1 }, reason: "the market at noon" });
    expect(s.tuningLine).toBe("Sensory detail +1");
  });

  it("Settle the tuning", async () => {
    await setChapterVoice(alice, book, ch, king);
    await setChapterSetting(alice, book, ch, king, await sv(), { status: "settled" });
    expect((await style()).setting?.status).toBe("settled");
    await rejects(
      async () => setChapterSetting(alice, book, ch, king, await sv(), { status: "done" }),
      ZodError,
    );
  });

  it("a stale setting version is refused", async () => {
    await setChapterVoice(alice, book, ch, king);
    const v = await sv();
    await tuneChapter(alice, book, ch, king, v, { n: 8, value: 4, override: false });
    await rejects(
      () => tuneChapter(alice, book, ch, king, v, { n: 8, value: 2, override: false }),
      Conflict,
    );
  });
});

describe("chapter-writing-style: Tuning within the range and overrides", () => {
  beforeEach(() => setChapterVoice(alice, book, ch, king));

  it("Tune inside the range; Slider stops at the range", async () => {
    await tuneChapter(alice, book, ch, king, await sv(), { n: 8, value: 4, override: false });
    const logs = captureLogs("warn");
    const err = await rejects(
      async () =>
        tuneChapter(alice, book, ch, king, await sv(), { n: 8, value: 5, override: false }),
      BookValidationError,
    );
    expect(err.message).toMatch(/Outside the voice's range/);
    expect(logs.lines.find((l) => l.event === "chapter.tuning.refused")).toMatchObject({
      dim: 8,
      reason: "range",
    });
    expect((await style()).setting?.tuning).toEqual({ "8": 1 });
  });

  it("Override needs a reason, then saves as outside; the reason can't be cleared", async () => {
    await rejects(
      async () =>
        tuneChapter(alice, book, ch, king, await sv(), { n: 8, value: 5, override: true }),
      BookValidationError,
    );
    await setChapterSetting(alice, book, ch, king, await sv(), { reason: "the fire" });
    const logs = captureLogs("info");
    await tuneChapter(alice, book, ch, king, await sv(), { n: 8, value: 5, override: true });
    expect(logs.lines.find((l) => l.event === "chapter.tuning.saved")).toMatchObject({
      tuned: 1,
      outside: 1,
    });
    expect((await style()).setting).toMatchObject({ tuning: { "8": 2 }, overrides: [8] });
    await rejects(
      async () => setChapterSetting(alice, book, ch, king, await sv(), { reason: "" }),
      BookValidationError,
    );
  });

  it("Scene dimension locked; unset dimension; Reset to voice base", async () => {
    const err = await rejects(
      async () =>
        tuneChapter(alice, book, ch, king, await sv(), { n: 28, value: 4, override: false }),
      BookValidationError,
    );
    expect(err.message).toMatch(/Scene cards set this dimension/);
    await rejects(
      async () =>
        tuneChapter(alice, book, ch, king, await sv(), { n: 12, value: 4, override: false }),
      BookValidationError,
    );
    await tuneChapter(alice, book, ch, king, await sv(), { n: 1, value: 5, override: false });
    await resetTuning(alice, book, ch, king, await sv());
    expect((await style()).setting).toMatchObject({ tuning: {}, overrides: [] });
  });

  it("Range narrowed later: the chapter keeps its value, other dimensions still tune", async () => {
    await tuneChapter(alice, book, ch, king, await sv(), { n: 8, value: 4, override: false });
    await setDimension(
      alice,
      book,
      king,
      (await getVoice(alice, book, king)).voice.version,
      8,
      dim(3, 2, 3),
    );
    await tuneChapter(alice, book, ch, king, await sv(), { n: 1, value: 5, override: false });
    const s = await style();
    expect(s.setting?.tuning).toEqual({ "8": 1, "1": 1 });
    const d8 = s.voice?.dims[7];
    expect(d8 && 3 + 1 > d8.max).toBe(true);
  });
});

describe("chapter-writing-style: Texture overrides", () => {
  beforeEach(() => setChapterVoice(alice, book, ch, king));
  const sound = { key: "sound words per 1,000", target: 4.5, low: 3, high: 6 };

  it("Add an override; kept across a switch and back; replace and remove", async () => {
    await textureOverrideOp(alice, book, ch, king, await sv(), { op: "add", item: sound });
    const hem = await voiceWithDims("NARR-HEMNGY");
    await setChapterVoice(alice, book, ch, hem);
    await setChapterVoice(alice, book, ch, king);
    expect((await style()).setting?.texture).toEqual([sound]);
    await textureOverrideOp(alice, book, ch, king, await sv(), {
      op: "add",
      item: { ...sound, target: 5 },
    });
    expect((await style()).setting?.texture).toEqual([{ ...sound, target: 5 }]);
    await textureOverrideOp(alice, book, ch, king, await sv(), { op: "remove", key: sound.key });
    expect((await style()).setting?.texture).toEqual([]);
  });

  it("Bad override", async () => {
    await rejects(
      async () =>
        textureOverrideOp(alice, book, ch, king, await sv(), {
          op: "add",
          item: { ...sound, key: "noise" },
        }),
      ZodError,
    );
    await rejects(
      async () =>
        textureOverrideOp(alice, book, ch, king, await sv(), {
          op: "add",
          item: { ...sound, low: 5 },
        }),
      ZodError,
    );
    expect((await style()).setting?.texture).toEqual([]);
  });
});
