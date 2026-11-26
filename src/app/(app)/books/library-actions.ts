"use server";

import { redirect } from "next/navigation";
import {
  createEntry,
  createGroup,
  saveBibleIntro,
  saveEntryBody,
  updateEntry,
  updateGroup,
} from "@/server/library/characters";
import { createFact, updateFact } from "@/server/library/continuity";
import { createLexiconEntry, updateLexiconEntry } from "@/server/library/lexicon";
import {
  createDoc,
  createFolder,
  renameFolder,
  saveDocBody,
  updateDocMeta,
} from "@/server/library/research";
import {
  addColourRow,
  createScenario,
  createSpot,
  getScenario,
  saveColourCurve,
  saveScenarioSection,
  updateColourRow,
  updateScenario,
  updateSpot,
} from "@/server/library/scenarios";
import type { LibrarySection } from "@/shared/library";
import { docFromText, type RichDoc } from "@/shared/rich-text";
import { bookAction, str, type ActionState } from "./action-result";

/** Where a library item opens: its section with `?sel=<id>`. */
const selHref = (bookId: string, section: LibrarySection, id: string) =>
  `/books/${bookId}/library/${section}?sel=${encodeURIComponent(id)}`;

/** Runs a create action and opens the new item, or returns the form's error. */
async function createThenOpen(
  op: string,
  form: FormData,
  section: LibrarySection,
  create: (
    actor: Parameters<Parameters<typeof bookAction>[2]>[0],
    bookId: string,
  ) => Promise<{
    id: string;
  }>,
): Promise<ActionState> {
  const bookId = str(form, "bookId");
  let id = "";
  const state = await bookAction(op, bookId, async (actor) => {
    id = (await create(actor, bookId)).id;
  });
  if (state.error) return state;
  redirect(selHref(bookId, section, id));
}

/** `prefix.CODE` form fields → `{ CODE: value }`. */
function langFields(form: FormData, prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (key.startsWith(prefix) && typeof value === "string") out[key.slice(prefix.length)] = value;
  }
  return out;
}

/** "Stage: Name" lines → stage names. A line without a colon is refused by the schema. */
function stageNamesFrom(text: string): { stage: string; name: string }[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const at = l.indexOf(":");
      return at < 0
        ? { stage: "", name: l }
        : { stage: l.slice(0, at).trim(), name: l.slice(at + 1).trim() };
    });
}

// ------------------------------------------------------------------ research

export async function saveFolderAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  return bookAction(id ? "library.renameFolder" : "library.createFolder", bookId, async (actor) => {
    if (id) await renameFolder(actor, bookId, id, str(form, "name"));
    else
      await createFolder(actor, bookId, {
        name: str(form, "name"),
        parentId: str(form, "parentId"),
      });
  });
}

export async function createDocAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return createThenOpen("library.createDoc", form, "research", (actor, bookId) =>
    createDoc(actor, bookId, { title: str(form, "title"), folderId: str(form, "folderId") }),
  );
}

export async function updateDocMetaAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const bookId = str(form, "bookId");
  return bookAction("library.updateDocMeta", bookId, (actor) =>
    updateDocMeta(actor, bookId, str(form, "id"), {
      title: str(form, "title"),
      truthLabel: str(form, "truthLabel"),
      folderId: str(form, "folderId"),
    }),
  );
}

export async function saveDocBodyAction(
  bookId: string,
  docId: string,
  body: unknown,
  version: number,
): Promise<ActionState> {
  // No revalidation: the editor already shows what was saved.
  return bookAction("library.saveDocBody", undefined, (actor) =>
    saveDocBody(actor, bookId, docId, body, version),
  );
}

// ------------------------------------------------------------------ characters

export async function saveGroupAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  if (!id)
    return createThenOpen("library.createGroup", form, "characters", async (actor, b) => {
      const g = await createGroup(actor, b, str(form, "title"));
      return { id: `group:${g.id}` };
    });
  return bookAction("library.updateGroup", bookId, (actor) =>
    updateGroup(actor, bookId, id, {
      title: str(form, "title"),
      intro: docFromText(str(form, "intro")),
    }),
  );
}

export async function saveEntryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  const stageNames = stageNamesFrom(str(form, "stageNames"));
  if (stageNames.some((s) => !s.stage))
    return { error: "Write each name by stage as Stage: Name, one per line.", field: "stageNames" };
  const input = {
    kind: str(form, "kind"),
    name: str(form, "name"),
    groupId: str(form, "groupId"),
    stageNames,
    speechVoiceCode: str(form, "speechVoiceCode"),
    chapterIds: form.getAll("chapterIds").map(String),
  };
  if (!id)
    return createThenOpen("library.createEntry", form, "characters", (actor, b) =>
      createEntry(actor, b, input),
    );
  return bookAction("library.updateEntry", bookId, (actor) =>
    updateEntry(actor, bookId, id, input),
  );
}

export async function saveEntryBodyAction(
  bookId: string,
  entryId: string,
  body: unknown,
  version: number,
): Promise<ActionState> {
  return bookAction("library.saveEntryBody", undefined, (actor) =>
    saveEntryBody(actor, bookId, entryId, body, version),
  );
}

export async function saveBibleIntroAction(
  bookId: string,
  body: unknown,
  version: number,
): Promise<ActionState> {
  return bookAction("library.saveBibleIntro", undefined, (actor) =>
    saveBibleIntro(actor, bookId, body, version),
  );
}

// ------------------------------------------------------------------ continuity

export async function saveFactAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  const input = {
    category: str(form, "category"),
    text: str(form, "text"),
    paragraphRefs: str(form, "paragraphRefs"),
    characterId: str(form, "characterId"),
  };
  return bookAction(id ? "library.updateFact" : "library.createFact", bookId, async (actor) => {
    if (id) await updateFact(actor, bookId, id, input);
    else await createFact(actor, bookId, input);
  });
}

// ------------------------------------------------------------------ scenarios

export async function saveScenarioAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  const input = {
    key: str(form, "key"),
    baseId: str(form, "baseId"),
    place: str(form, "place"),
    period: str(form, "period"),
    truthLine: str(form, "truthLine"),
    usedBy: str(form, "usedBy"),
  };
  if (!id)
    return createThenOpen("library.createScenario", form, "scenarios", (actor, b) =>
      createScenario(actor, b, input),
    );
  return bookAction("library.updateScenario", bookId, (actor) =>
    updateScenario(actor, bookId, id, input),
  );
}

export async function saveScenarioSectionAction(
  bookId: string,
  scenarioId: string,
  section: string,
  body: unknown,
  version: number,
): Promise<ActionState> {
  return bookAction("library.saveScenarioSection", undefined, (actor) =>
    saveScenarioSection(actor, bookId, scenarioId, section, body, version),
  );
}

export async function saveSpotAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  const input = { key: str(form, "key"), body: docFromText(str(form, "body")) };
  return bookAction(id ? "library.updateSpot" : "library.createSpot", bookId, async (actor) => {
    if (id) await updateSpot(actor, bookId, id, input);
    else await createSpot(actor, bookId, str(form, "scenarioId"), input);
  });
}

// ------------------------------------------------------------------ colour script

export async function saveColourCurveAction(
  bookId: string,
  body: unknown,
  version: number,
): Promise<ActionState> {
  return bookAction("library.saveColourCurve", undefined, (actor) =>
    saveColourCurve(actor, bookId, body, version),
  );
}

export async function saveColourRowAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  const input = Object.fromEntries(
    [
      "scenarioId",
      "label",
      "chapters",
      "dominant",
      "accent",
      "light",
      "air",
      "feeling",
      "note",
    ].map((k) => [k, str(form, k)]),
  );
  return bookAction(
    id ? "library.updateColourRow" : "library.addColourRow",
    bookId,
    async (actor) => {
      if (id) await updateColourRow(actor, bookId, id, input);
      else await addColourRow(actor, bookId, input);
    },
  );
}

// ------------------------------------------------------------------ lexicon

export async function saveLexiconAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  const input = {
    key: str(form, "key"),
    kind: str(form, "kind"),
    word: str(form, "word"),
    originLanguage: str(form, "originLanguage"),
    usedBy: str(form, "usedBy"),
    source: str(form, "source"),
    terms: langFields(form, "term."),
    notes: langFields(form, "note."),
  };
  if (!id)
    return createThenOpen("library.createLexiconEntry", form, "lexicon", (actor, b) =>
      createLexiconEntry(actor, b, input),
    );
  return bookAction("library.updateLexiconEntry", bookId, (actor) =>
    updateLexiconEntry(actor, bookId, id, input),
  );
}

export async function loadScenarioSectionAction(
  bookId: string,
  scenarioId: string,
  section: "body" | "traps" | "established",
): Promise<ActionState & { body?: RichDoc }> {
  return bookAction<ActionState & { body?: RichDoc }>(
    "library.getScenario",
    undefined,
    async (actor) => {
      const s = await getScenario(actor, bookId, scenarioId);
      return { body: s[section], version: s.version };
    },
  );
}
