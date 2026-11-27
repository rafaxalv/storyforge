"use server";

import { redirect } from "next/navigation";
import { createAuthor, deleteAuthor, updateAuthor } from "@/server/voices/author-library";
import {
  resetTuning,
  setChapterSetting,
  setChapterVoice,
  textureOverrideOp,
  tuneChapter,
} from "@/server/voices/chapter-style";
import { saveVersion } from "@/server/voices/versions";
import {
  createVoice,
  deleteVoice,
  listOp,
  setDimension,
  setProfile,
  setText,
  type ListPath,
} from "@/server/voices/voices";
import { DIMENSIONS } from "@/shared/framework";
import { bookAction, int as num, str, type ActionState } from "./action-result";

const stylesHref = (bookId: string, section: "voices" | "authors", sel?: string, part?: string) => {
  const q = new URLSearchParams();
  if (sel) q.set("sel", sel);
  if (part) q.set("part", part);
  const s = q.toString();
  return `/books/${bookId}/styles/${section}${s ? `?${s}` : ""}`;
};

/** A form field that may be absent: undefined when the form does not have it. */
const opt = (form: FormData, key: string) => (form.has(key) ? str(form, key) : undefined);

/** "" → null, else a number (NaN is refused by the schemas). */
const numOrNull = (form: FormData, key: string) => {
  const v = str(form, key).trim();
  return v === "" ? null : Number(v.replace(",", "."));
};

export async function createVoiceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  let id = "";
  const state = await bookAction("voices.create", bookId, async (actor) => {
    id = (
      await createVoice(actor, bookId, {
        code: str(form, "code").trim().toUpperCase(),
        type: str(form, "type"),
        name: str(form, "name"),
        copyOf: str(form, "copyOf") || undefined,
      })
    ).id;
  });
  if (state.error) return state;
  redirect(stylesHref(bookId, "voices", id));
}

/** Name, status, who and when, based on (panel) or tags and the literacy note (Profile). */
export async function voiceProfileAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  return bookAction("voices.profile", bookId, async (actor) => {
    const tags = form.has("tags.form")
      ? {
          narrativePerson: str(form, "tags.narrativePerson"),
          addressedTo: str(form, "tags.addressedTo"),
          form: str(form, "tags.form"),
          literacy: str(form, "tags.literacy"),
          language: str(form, "tags.language"),
        }
      : undefined;
    return setProfile(actor, bookId, str(form, "id"), num(form, "version"), {
      name: opt(form, "name"),
      status: opt(form, "status"),
      whoWhen: opt(form, "whoWhen"),
      basedOn: opt(form, "basedOn"),
      literacyNote: opt(form, "literacyNote"),
      tags,
    });
  });
}

export async function voiceTextAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  return bookAction("voices.text", bookId, (actor) =>
    setText(actor, bookId, str(form, "id"), num(form, "version"), {
      field: str(form, "field"),
      lang: str(form, "lang") || undefined,
      value: str(form, "value"),
    }),
  );
}

/** The item a list form describes, by the kind of list. */
function itemFrom(list: string, form: FormData): unknown {
  if (list.startsWith("rules.")) {
    return {
      title: str(form, "title"),
      why: str(form, "why"),
      do: str(form, "do"),
      dont: str(form, "dont"),
    };
  }
  if (list === "references" || list === "texture.blend" || list === "layer.references") {
    return {
      name: str(form, "name"),
      weight: num(form, "weight"),
      why: str(form, "why"),
      authorId: str(form, "authorId") || null,
    };
  }
  if (list === "layer.offsets") {
    return { dim: num(form, "dim"), delta: num(form, "delta"), reason: str(form, "reason") };
  }
  if (list === "layer.targets") {
    return {
      key: str(form, "key"),
      target: numOrNull(form, "target"),
      low: numOrNull(form, "low"),
      high: numOrNull(form, "high"),
      note: str(form, "note"),
    };
  }
  return str(form, "text");
}

/** Add, edit, remove or move one item of a list inside a voice. */
export async function voiceListAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const list = str(form, "list") as ListPath;
  const op = str(form, "op");
  return bookAction("voices.list", bookId, (actor) =>
    listOp(actor, bookId, str(form, "id"), num(form, "version"), {
      list,
      lang: str(form, "lang") || undefined,
      op,
      index: form.has("index") ? num(form, "index") : undefined,
      item: op === "add" || op === "update" ? itemFrom(list, form) : undefined,
    }),
  );
}

/** A slider or range change of one dimension (called from the dimension editor). */
export async function voiceDimAction(
  bookId: string,
  voiceId: string,
  version: number,
  n: number,
  value: { base: number; min: number; max: number; note: string } | null,
): Promise<ActionState> {
  return bookAction("voices.dimension", bookId, (actor) =>
    setDimension(actor, bookId, voiceId, version, n, value),
  );
}

export async function saveVersionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  return bookAction("voices.version", bookId, async (actor) => {
    await saveVersion(actor, bookId, str(form, "id"), {
      changeLog: str(form, "changeLog"),
      major: form.get("major") === "on",
    });
  });
}

export async function deleteVoiceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const state = await bookAction("voices.delete", bookId, (actor) =>
    deleteVoice(actor, bookId, str(form, "id")),
  );
  if (state.error) return state;
  redirect(stylesHref(bookId, "voices"));
}

/* ---------- Author Library ---------- */

function authorFrom(form: FormData) {
  return {
    name: str(form, "name"),
    work: str(form, "work"),
    tags: {
      person: str(form, "tags.person"),
      addressedTo: str(form, "tags.addressedTo"),
      form: str(form, "tags.form"),
      literacy: str(form, "tags.literacy"),
    },
    portrait: str(form, "portrait"),
    source: str(form, "source"),
    scores: DIMENSIONS.map((d) => {
      const score = str(form, `score.${d.number}`);
      return score === ""
        ? null
        : { score: Number(score), reason: str(form, `reason.${d.number}`) };
    }),
  };
}

export async function saveAuthorAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const id = str(form, "id");
  if (id) {
    return bookAction("authors.update", bookId, (actor) =>
      updateAuthor(actor, bookId, id, authorFrom(form)),
    );
  }
  let created = "";
  const state = await bookAction("authors.create", bookId, async (actor) => {
    created = (await createAuthor(actor, bookId, authorFrom(form))).id;
  });
  if (state.error) return state;
  redirect(stylesHref(bookId, "authors", created));
}

export async function deleteAuthorAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const state = await bookAction("authors.delete", bookId, (actor) =>
    deleteAuthor(actor, bookId, str(form, "id")),
  );
  if (state.error) return state;
  redirect(stylesHref(bookId, "authors"));
}

/* ---------- chapter writing style ---------- */

export async function chapterVoiceAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookId = str(form, "bookId");
  return bookAction("chapter.style.voice", bookId, (actor) =>
    setChapterVoice(actor, bookId, str(form, "chapterId"), str(form, "voiceId") || null),
  );
}

export async function chapterSettingAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const ids = [str(form, "chapterId"), str(form, "voiceId"), num(form, "version")] as const;
  return bookAction("chapter.style.setting", bookId, (actor) => {
    if (form.get("op") === "reset") return resetTuning(actor, bookId, ...ids);
    return setChapterSetting(actor, bookId, ...ids, {
      reason: opt(form, "reason"),
      status: opt(form, "status"),
    });
  });
}

export async function chapterTextureAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const bookId = str(form, "bookId");
  const op = str(form, "op");
  return bookAction("chapter.style.texture", bookId, (actor) =>
    textureOverrideOp(
      actor,
      bookId,
      str(form, "chapterId"),
      str(form, "voiceId"),
      num(form, "version"),
      {
        op,
        key: opt(form, "key"),
        item:
          op === "add"
            ? {
                key: str(form, "key"),
                target: numOrNull(form, "target"),
                low: numOrNull(form, "low"),
                high: numOrNull(form, "high"),
              }
            : undefined,
      },
    ),
  );
}

/** One tuning slider change (called from the chapter panel). */
export async function chapterTuneAction(
  bookId: string,
  chapterId: string,
  voiceId: string,
  version: number,
  change: { n: number; value: number | null; override: boolean },
): Promise<ActionState> {
  return bookAction("chapter.style.tune", bookId, (actor) =>
    tuneChapter(actor, bookId, chapterId, voiceId, version, change),
  );
}
