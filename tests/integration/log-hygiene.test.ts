import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteAccount, updateDisplayName } from "@/server/account/account";
import { getActor } from "@/server/auth/actor";
import { getEnv } from "@/server/env";
import { closeQueue } from "@/server/jobs/queue";
import { captureLogs } from "../helpers";
import { clearOutbox, latestLink, resetAuthTables, signIn } from "./auth-helpers";

beforeAll(async () => {
  await resetAuthTables();
  await clearOutbox();
});
afterAll(closeQueue);

describe("log hygiene across sign-in, rename and deletion", () => {
  it("never logs the email address, the link token, the session token or the secret", async () => {
    const { lines } = captureLogs("trace");
    const email = "private.person@example.com";
    const { cookie, headers } = await signIn(email);
    const token = new URL(await latestLink(email)).searchParams.get("token") ?? "";
    const sessionToken = cookie.match(/session_token=([^;.]+)/)?.[1] ?? "";
    const me = await getActor(headers);
    await updateDisplayName(me, me.userId, "Private Person");
    await deleteAccount(headers, "DELETE");

    const all = JSON.stringify(lines);
    expect(lines.length).toBeGreaterThan(5);
    expect(token.length).toBeGreaterThan(10);
    expect(sessionToken.length).toBeGreaterThan(10);
    for (const secret of [
      email,
      "private.person",
      token,
      sessionToken,
      getEnv().BETTER_AUTH_SECRET,
    ]) {
      expect(all).not.toContain(secret);
    }
  });
});

describe("book-profile: Logs carry ids only", () => {
  it("never logs titles, one-liners, notes, rule, Concept, part or chapter text", async () => {
    const { makeAuthor } = await import("./book-helpers");
    const { createBook, updateProfile, updateTruthLabels, deleteBook } =
      await import("@/server/books/books");
    const { addLanguage, renameLanguage } = await import("@/server/books/languages");
    const { addRule } = await import("@/server/books/rules");
    const { saveConcept } = await import("@/server/books/concept");
    const { createPart, createChapter, renameChapter } = await import("@/server/books/structure");
    const { lines } = captureLogs("trace");
    const s = (field: string) => `SENTINEL-${field}-7f3a`;
    const doc = (text: string) => ({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });

    const author = await makeAuthor();
    const { id } = await createBook(author, {
      title: s("title"),
      languageCode: "EN",
      languageName: s("langname"),
    });
    await updateProfile(
      author,
      id,
      {
        title: s("title2"),
        oneLiner: s("oneliner"),
        lengthTarget: "",
        lengthLimit: "",
        peopleNotes: s("notes"),
      },
      1,
    );
    await updateTruthLabels(author, id, [s("label")], 2);
    const { id: fr } = await addLanguage(author, id, { code: "FR", name: s("fr") });
    await renameLanguage(author, id, fr, s("fr2"));
    await addRule(author, id, doc(s("rule")));
    await saveConcept(author, id, doc(s("concept")), 1);
    const { id: part } = await createPart(author, id, { EN: s("part") });
    const { id: ch } = await createChapter(author, id, {
      code: "01",
      titles: { EN: s("chapter") },
      partId: part,
    });
    await renameChapter(author, id, ch, { EN: s("chapter2"), FR: s("chapterfr") });
    await deleteBook(author, id, "wrong").catch(() => undefined);
    await deleteBook(author, id, s("title2"));

    const all = JSON.stringify(lines);
    expect(
      lines.filter((l) => String(l.event).match(/^(book|concept|part|chapter)\./)).length,
    ).toBeGreaterThan(8);
    expect(all).not.toContain("SENTINEL");
  });
});

describe("research-library: Logs carry ids, kinds and counts only", () => {
  it("never logs library text, file names, words, notes or keys' text", async () => {
    const { readFile } = await import("node:fs/promises");
    const { makeAuthor, makeBook } = await import("./book-helpers");
    const { addLanguage, removeLanguage } = await import("@/server/books/languages");
    const research = await import("@/server/library/research");
    const { uploadResearchFile } = await import("@/server/library/uploads");
    const characters = await import("@/server/library/characters");
    const continuity = await import("@/server/library/continuity");
    const scenarios = await import("@/server/library/scenarios");
    const lexicon = await import("@/server/library/lexicon");
    const { lines } = captureLogs("trace");
    const s = (field: string) => `SENTINEL-${field}-7f3a`;
    const doc = (text: string) => ({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text },
            {
              type: "text",
              text: s("linktext"),
              marks: [{ type: "link", attrs: { href: "https://example.org/SENTINEL-href-7f3a" } }],
            },
          ],
        },
      ],
    });

    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: pt } = await addLanguage(a, id, { code: "PT", name: "Português" });

    const { id: folder } = await research.createFolder(a, id, { name: s("folder") });
    await research.renameFolder(a, id, folder, s("folder2"));
    const { id: d } = await research.createDoc(a, id, { title: s("doctitle"), folderId: folder });
    await research.saveDocBody(a, id, d, doc(s("docbody")), 1);
    await research.updateDocMeta(a, id, d, { title: s("doctitle2"), truthLabel: "DOCUMENTED" });
    const { id: file } = await uploadResearchFile(a, id, {
      bytes: new Uint8Array(await readFile("tests/fixtures/files/sample.pdf")),
      fileName: `${s("filename")}.pdf`,
      title: s("filetitle"),
    });
    await uploadResearchFile(a, id, {
      bytes: new Uint8Array(await readFile("tests/fixtures/files/evil.svg")),
      fileName: `${s("refused")}.svg`,
    }).catch(() => undefined);
    await research.deleteDoc(a, id, file);

    await characters.saveBibleIntro(a, id, doc(s("intro")), 0);
    const { id: g } = await characters.createGroup(a, id, s("group"));
    await characters.updateGroup(a, id, g, { title: s("group2"), intro: doc(s("groupintro")) });
    const { id: e } = await characters.createEntry(a, id, {
      name: s("name"),
      groupId: g,
      stageNames: [{ stage: s("stage"), name: s("stagename") }],
      speechVoiceCode: "CHAR-SENTINEL",
    });
    await characters.saveEntryBody(a, id, e, doc(s("entrybody")), 1);
    await continuity.createFact(a, id, {
      category: "character",
      text: s("fact"),
      paragraphRefs: "01.003",
      characterId: e,
    });

    const { id: sc } = await scenarios.createScenario(a, id, {
      key: "sentinel-place",
      place: s("place"),
      truthLine: s("truth"),
      usedBy: s("usedby"),
    });
    await scenarios.saveScenarioSection(a, id, sc, "traps", doc(s("traps")), 1);
    const { id: spot } = await scenarios.createSpot(a, id, sc, {
      key: "quay",
      body: doc(s("spot")),
    });
    await scenarios.updateSpot(a, id, spot, { body: doc(s("spot2")) });
    await scenarios.saveColourCurve(a, id, doc(s("curve")), 0);
    await scenarios.addColourRow(a, id, {
      scenarioId: sc,
      dominant: s("dominant"),
      note: s("cnote"),
    });

    await lexicon.createLexiconEntry(a, id, {
      key: "senzala",
      word: s("word"),
      originLanguage: s("origin"),
      terms: { PT: s("term") },
      notes: { EN: s("noteen"), PT: s("notept") },
      source: s("source"),
    });
    await lexicon.listLexicon(a, id, s("search"));
    await removeLanguage(a, id, pt);

    const all = JSON.stringify(lines);
    expect(
      lines.filter((l) =>
        String(l.event).match(
          /^(research|character|continuity|scenario|colour_script|lexicon|storage)\./,
        ),
      ).length,
    ).toBeGreaterThan(15);
    expect(all).not.toContain("SENTINEL");
    expect(all).not.toContain("example.org");
  });
});

describe("voices: Logs carry ids, kinds and counts only", () => {
  it("never logs voice names, rules, notes, reasons, change-log lines, portraits or paragraphs", async () => {
    const { makeAuthor, makeBook } = await import("./book-helpers");
    const { addLanguage, removeLanguage } = await import("@/server/books/languages");
    const { createChapter } = await import("@/server/books/structure");
    const voices = await import("@/server/voices/voices");
    const versions = await import("@/server/voices/versions");
    const style = await import("@/server/voices/chapter-style");
    const authors = await import("@/server/voices/author-library");
    const { authorInput } = await import("./voice-helpers");
    const { lines } = captureLogs("trace");
    const s = (field: string) => `SENTINEL-${field}-7f3a`;
    const alice = await makeAuthor("Alice");
    const book = await makeBook(alice);
    const pt = await addLanguage(alice, book, { code: "PT-BR", name: "Português" });
    const author = await authors.createAuthor(alice, book, {
      ...authorInput(s("author")),
      portrait: s("portrait"),
      scores: authorInput("x", 31).scores.map((sc) => sc && { ...sc, reason: s("reason") }),
    });
    const id = (
      await voices.createVoice(alice, book, {
        code: "NARR-KING",
        type: "narrator",
        name: s("name"),
      })
    ).id;
    let version = (await voices.getVoice(alice, book, id)).voice.version;
    const step = async (r: Promise<{ version: number }>) => void (version = (await r).version);
    await step(
      voices.setProfile(alice, book, id, version, { whoWhen: s("who"), basedOn: s("based") }),
    );
    await step(
      voices.setDimension(alice, book, id, version, 8, {
        base: 3,
        min: 2,
        max: 4,
        note: s("note"),
      }),
    );
    const rule = { title: s("rule"), why: s("why"), do: s("do"), dont: s("dont") };
    await step(
      voices.listOp(alice, book, id, version, { list: "rules.voice", op: "add", item: rule }),
    );
    const ref = { name: s("ref"), weight: 60, why: s("refwhy"), authorId: author.id };
    await step(
      voices.listOp(alice, book, id, version, { list: "references", op: "add", item: ref }),
    );
    await step(
      voices.listOp(alice, book, id, version, { list: "texture.caps", op: "add", item: s("cap") }),
    );
    await step(
      voices.listOp(alice, book, id, version, {
        list: "layer.offsets",
        lang: "EN",
        op: "add",
        item: { dim: 4, delta: 1, reason: s("offset") },
      }),
    );
    await step(
      voices.listOp(alice, book, id, version, {
        list: "layer.targets",
        lang: "EN",
        op: "add",
        item: { key: "fragments", target: 7.5, low: 5, high: 9, note: s("target") },
      }),
    );
    await step(
      voices.setText(alice, book, id, version, {
        lang: "PT-BR",
        field: "referenceParagraph",
        value: s("para"),
      }),
    );
    // a refused change logs its kind, not the value
    await voices
      .listOp(alice, book, id, version, {
        list: "layer.offsets",
        lang: "EN",
        op: "add",
        item: { dim: 12, delta: 1, reason: s("bad") },
      })
      .catch(() => undefined);
    await versions.saveVersion(alice, book, id, { changeLog: s("log") });
    await versions.voiceHistory(alice, book, id);
    const ch = await createChapter(alice, book, { code: "01", titles: { EN: s("title") } });
    await style.setChapterVoice(alice, book, ch.id, id);
    let sv = (await style.getChapterStyle(alice, book, ch.id)).setting?.version ?? 0;
    sv = (
      await style.setChapterSetting(alice, book, ch.id, id, sv, { reason: s("chapter-reason") })
    ).version;
    sv = (await style.tuneChapter(alice, book, ch.id, id, sv, { n: 8, value: 5, override: true }))
      .version;
    await style
      .tuneChapter(alice, book, ch.id, id, sv, { n: 28, value: 4, override: false })
      .catch(() => undefined);
    await removeLanguage(alice, book, pt.id);
    await authors.deleteAuthor(alice, book, author.id);
    await voices
      .setText(alice, book, id, 1, { field: "whoWhen", value: s("stale") })
      .catch(() => undefined);

    const all = JSON.stringify(lines);
    const events = lines.map((l) => String(l.event));
    for (const e of [
      "voice.created",
      "voice.saved",
      "voice.refused",
      "voice.conflict",
      "voice.version.saved",
      "chapter.style.voice.set",
      "chapter.tuning.saved",
      "chapter.tuning.refused",
      "author.entry.created",
      "author.entry.deleted",
      "book.language.removed",
    ]) {
      expect(events, e).toContain(e);
    }
    expect(all).not.toContain("SENTINEL");
  });
});
