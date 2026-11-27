---
feature: voices
epic: E04
change: e04-voices
status: final
updated: 2026-11-27
# --- findability: keep these lists exact; agents grep them ---
files: [src/server/voices/core.ts, src/server/voices/voices.ts, src/server/voices/versions.ts, src/server/voices/chapter-style.ts, src/server/voices/author-library.ts, src/server/db/schema/voices.ts, src/server/db/migrations/0004_voices.sql, src/server/books/languages.ts, src/shared/voice.ts, src/shared/texture-measures.ts, src/shared/framework.ts, src/shared/id-scheme.ts, src/client/dim-slider.tsx, src/app/(app)/books/[bookId]/styles/page.tsx, src/app/(app)/books/[bookId]/styles/[section]/page.tsx, src/app/(app)/books/_styles/shell.tsx, src/app/(app)/books/_styles/voices.tsx, src/app/(app)/books/_styles/voice-parts.tsx, src/app/(app)/books/_styles/authors.tsx, src/app/(app)/books/_styles/chapter-style.tsx, src/app/(app)/books/_styles/dim-controls.tsx, src/app/(app)/books/_styles/forms.tsx, src/app/(app)/books/voice-actions.ts, src/app/(app)/books/library-forms.tsx, src/app/(app)/books/[bookId]/page.tsx, src/app/(app)/books/_library/characters.tsx, src/app/(app)/books/book-nav.tsx, src/app/(app)/books/forms.tsx, src/app/globals.css, tests/unit/voice.test.ts, tests/integration/voices.test.ts, tests/integration/chapter-style.test.ts, tests/integration/author-library.test.ts, tests/integration/voices-access.test.ts, tests/integration/voice-helpers.ts, tests/integration/log-hygiene.test.ts, tests/e2e/voices.spec.ts]
entrypoints: ["/books/[bookId]/styles", "/books/[bookId]/styles/voices?sel=<voiceId>&part=profile|rules|texture|lang-<CODE>|history", "/books/[bookId]/styles/authors?sel=<entryId>|new", "/books/[bookId]?sel=<chapterId> (Chapters panel: Writing style)", "server action: createVoiceAction", "server action: voiceProfileAction", "server action: voiceTextAction", "server action: voiceListAction", "server action: voiceDimAction", "server action: saveVersionAction", "server action: deleteVoiceAction", "server action: saveAuthorAction", "server action: deleteAuthorAction", "server action: chapterVoiceAction", "server action: chapterSettingAction", "server action: chapterTextureAction", "server action: chapterTuneAction", "lookup: getChapterStyle", "lookup: listChapterVoices"]
loggers: [storyforge:voices, storyforge:voices:chapter, storyforge:books, storyforge:access]
events: [voice.created, voice.saved, voice.refused, voice.conflict, voice.version.saved, voice.version.refused, voice.diff, voice.deleted, voice.delete.refused, voices.limit, chapter.style.voice.set, chapter.style.conflict, chapter.tuning.saved, chapter.tuning.refused, chapter.style.status, chapter.texture.saved, author.entry.created, author.entry.updated, author.entry.deleted, book.language.removed, books.action, access.denied]
env: []
specs: [voices, chapter-writing-style, author-library, book-profile, character-bible]
depends_on: [book-profile, private-library]
keywords: [voice, voices, writing styles, writing style, narrator, speech voice, NARR-, CHAR-SPEECH, 31 dimensions, framework, dimension slider, range band, tuning, override, chapter voice, language layer, offsets, texture targets, texture overrides, TARGET_LABELS, measure labels, author library, reference authors, weights, version, change log, history, diff]
---

# Voices & chapter writing styles

## What it does

A book's voices are defined as cowriter defines them, and each chapter picks one and tunes it. Everything sits behind a **Writing styles** tab (Concept · Library · Writing styles · Chapters · Profile), laid out like the Manuscript Desk's tab of that name (`lab.png`).

- **Voices.**
  - **Identity:** each has a cowriter id that never changes. The prefix must match the type: `NARR-` narrator, `AUTHOR-` author voice, `BASE-` base voice or base speech, `CHAR-…-SPEECH` character speech, `DOC-` document voice.
  - **Profile:** a name, a status (draft, active, retired), "Who and when", "Based on", the five framework tags and a literacy note.
  - **Dimensions:** the 31 framework dimensions in groups A–G. Each is either "not set" or has a base, a range (1 ≤ min ≤ base ≤ max ≤ 5) and a note.
  - **Rules and notes:** four rule sets (voice rules, conveying feeling, narrative technique, scene architecture), core reference authors with weights, neighbour voices and open decisions.
  - **Texture:** a blend with weights, pattern caps and writer guidance.
  - **Language layers:** one per book language, holding:
    - references;
    - offsets of ±1 on 4, 5, 6, 7 and 11 only, each with a reason;
    - vocabulary, phrase-building, address and dialogue, literacy markers;
    - language rules;
    - a texture-targets table keyed by cowriter's measure labels;
    - the function-word profile and a reference paragraph.
- **Versions.** Edits change a working copy. **Save version** with a change-log line records `0.1`, `0.2` … `0.10`, or the next whole number for a major version. It is refused when nothing changed. History lists versions newest first, each with the dimensions whose base or range changed (`5 Sentence length and rhythm: 2 (1–3) → 3 (2–4)`) and the other sections that changed.
- **Chapter writing style**, in the Chapters panel of a selected chapter (the Desk's side panel):
  - **Voice:** the voice in use (any type except speech voices); the chapter cell shows its id.
  - **Settings per voice:** tuning, reason, status (to settle / settled) and up to 20 texture overrides, kept for each voice the chapter has used. Switching the voice and back restores them.
  - **Sliders:** stay inside the voice's range. Going outside needs the "Override the voice's range" box and a reason. Dimensions 19, 20 and 27–30 are locked, because scene cards set them (E05).
- **Author Library:** reference authors with a work, four tags, a portrait, a source and 31 scores (1–5 or none) with one-line reasons. The list shows "n of 31 scores". References in voices can link to an entry. Deleting the entry keeps the name and weight and drops the link.
- **Speech voices for characters:** the Character Bible entry's speech-voice code links to the voice with that id, or shows "no voice yet". The form suggests the book's speech voices.

Stories: E04/US-1 to US-5.

## How it works

```mermaid
flowchart LR
  P[_styles pages: voices, authors] -->|server actions| A[voice-actions.ts]
  C[Chapters panel: ChapterStyleSection] -->|server actions| A
  S[Sliders: dim-controls.tsx SaveQueue] -->|voiceDimAction / chapterTuneAction| A
  A --> D[src/server/voices/*]
  D --> DB[(Postgres: 0004_voices)]
  L[books/languages.ts removeLanguage] --> D
```

**Tables** (`0004_voices`). Every table cascades from `book`.

- **`voice`:**
  - `code` is unique per book and never updated.
  - `content` (jsonb) is the working copy.
  - `content_hash` is the sha256 of the canonical JSON of name, status and content.
  - `version` is the edit counter.
- **`voice_version`:** `major` and `minor`, `change_log`, an immutable `snapshot` (name, status, content) and its hash.
- **`chapter_style`:** the chapter's voice in use. `voice_id` is **ON DELETE NO ACTION**, not RESTRICT. NO ACTION is checked at the end of the statement, so deleting a book still cascades through voices and chapter styles in one statement, while deleting a voice in use directly fails.
- **`chapter_voice_setting`:** primary key (chapter, voice). Holds `tuning` (jsonb `{dim: offset}`), `overrides int[]`, `reason`, `status`, `texture` and `version`.
- **`author_library_entry`:** names unique per book, case-insensitive.

**One schema for a voice.** `src/shared/voice.ts` holds:

- the strict zod `VoiceContent` with every limit (unknown keys are refused);
- version numbering (`nextVersion`, `formatVersion`);
- `diffVoices` for the history;
- `moveBase`, a range that keeps its width when the base moves;
- the tuning rule (`checkTuning`, `chapterValue`, `isOutside`, `TUNING_REFUSAL`).

The pages and the server both use it. `src/shared/texture-measures.ts` is cowriter's `TARGET_LABELS`, ported verbatim from `texture.py` (35 labels; `key` is the lowercase label as `texture.py` matches it, and `measure` is its internal key for E12). The framework itself (tags, dimensions, poles, `LANGUAGE_SENSITIVE`, `SCENE_LEVEL`) was already in `src/shared/framework.ts`.

**Every edit of a working copy goes through `editVoice`** (`src/server/voices/core.ts`):

1. Lock the book (`withBook`).
2. `childIn` the voice.
3. Compare the client's `version`; a stale version logs `voice.conflict` and answers "changed elsewhere".
4. Apply the part's change.
5. Parse the whole result with `VoiceContent` (which also enforces list limits and uniqueness) and cap it at 256,000 characters of JSON.
6. Write it with `writeVoiceContent`: new hash, `version + 1`, DB clock.

Field validation runs inside step 4, so a refused value is logged as `voice.refused` with its part and the zod code.

Parts are `setProfile`, `setDimension`, `setText` (top-level or layer texts) and `listOp`. `listOp` handles add, update, remove, up and down for the rule sets, references, texture blend, caps, guidance, and the layer references, rules, offsets and targets. A layer's language must be one of the book's. A missing layer key means an empty layer, so adding a language writes nothing. `writeVoiceContent` is also used by `stripVoiceLanguage` (in `removeLanguage`'s transaction; saved versions keep their layer) and by `deleteAuthor` (drops `authorId` from every reference list).

**Versions** (`versions.ts`):

- **Saving.** `saveVersion` compares the working copy's hash with the latest version's, refuses `unchanged` and anything past 500 versions, and inserts the snapshot.
- **History.** `voiceHistory` reads the newest 50 versions plus the one before them and diffs each against its predecessor. The first version is diffed against an empty voice, so it lists the dimensions that are set.
- **For E06.** Paragraphs reference `voice_version.id`.

**Deleting a voice** is refused while a chapter that is not removed uses it ("One chapter uses this voice…"). Chapters removed in the outline lose the voice. Versions and chapter settings cascade. Characters keep their code and show "no voice yet".

**Chapter writing style** (`chapter-style.ts`):

- **Picking a voice.** `setChapterVoice` upserts `chapter_style` and creates the setting row on first use; other voices' rows stay.
- **Tuning.** `tuneChapter` runs `checkTuning` on the changed dimension only, so a value that a later range change left outside stays and is shown as outside instead of blocking other edits. It refuses:
  - a scene dimension;
  - a dimension the voice has not set;
  - a value off the 1–5 scale;
  - a value outside the range without an override;
  - an override while the reason is empty.
- **Reason, status, reset, texture.** The reason can't be cleared while overrides exist. `resetTuning` clears tuning and overrides. `textureOverrideOp` adds (replacing by measure) or removes an override.
- **Concurrency.** Every setting write carries the setting's own `version`.
- **Reads.** The chapter panel reads only the in-use voice's `content`, and tuning writes read only `content -> 'dims'`.

**Pages** (`src/app/(app)/books/_styles/`):

- **Shell.** `StylesShell` holds the section switcher (Voices · Author Library; above the page on narrow screens).
- **Panel (the Desk's Stage 1).** The voice list (`.vl-list`: mono id with `· draft`, name below), New voice (empty or "Copy of …"), then the selected voice's name, status, who and when, based on, and its version line.
- **Main column.** The header (`h1` id, version chip, "changed since 0.N"), Save version, then part tabs: Profile, Rules, Texture, one per language, History.
- **Shared blocks.** `voice-parts.tsx` holds `TextForm`, `RuleSet`, `RefList`, `StringList`, `Offsets`, `Targets` and `History`.
- **Chapters page.** `ChapterStyleSection` renders in the Chapters page's panel.

Forms use E03's `ActionForm`, which keeps typed values and now has `resetOnOk` and `submitClass`. One-button actions (move, remove, settle, delete with a confirm) use `OpButton`.

**Sliders** (`src/client/dim-slider.tsx`, `_styles/dim-controls.tsx`):

- **Drawing.** `DimSlider` draws the Desk's slider (`ch.png`): a track, five dots (dotted outside the range), the range band, a ring at the base and an accent thumb. A native range input lies over it for keyboard and screen readers. A tip shows "Name · k · pole" on hover or focus.
- **On the voice page.** `VoiceDimEditor` moves the base (the range keeps its width) and edits the range ends and the note.
- **In the chapter panel.** `TuneSlider` stays inside the voice's range unless overridden, shows the Desk hint at the edge, and locks scene dimensions.
- **Saving.** Each editor sits in a `SaveQueue`: saves run one at a time, each with the version the previous one returned, and a conflict triggers `router.refresh()`.

**For E05–E07:**

- E05 reads a chapter's voice range through `getChapterStyle`.
- E06 references `voice_version.id`.
- E07 maps the voice file to `content`:
  - `## Target profile` rows → `dims`;
  - the `Voice rules` / `Conveying feeling` numbered items → `rules`;
  - `## Language layer: <CODE>` → `layers[CODE]`;
  - `## Change log` → versions;
  - `chapters/chapter-NN.md` Status/Tuning/Texture/Reason → `chapter_voice_setting`;
  - `chapter-writing-styles.csv` → `chapter_style`.

## Logs

Ids, kinds and counts only: never names, rule texts, notes, reasons, change-log lines, portraits, measure targets or paragraphs. `tests/integration/log-hygiene.test.ts` runs every voice function with sentinel text.

- `storyforge:voices`:
  - `voice.saved {voiceId, part, version, ms}`;
  - `voice.refused` (warn, `part`, `reason` = zod code or `rule`);
  - `voice.conflict`;
  - `voice.version.saved {number, dimsChanged, sectionsChanged}` and `voice.version.refused {reason: unchanged|limit}`;
  - `voice.delete.refused {chapters}`;
  - `author.entry.* {scored, linksCleared}`;
  - `voices.limit`;
  - `voice.diff {versions, ms}` at debug.
- `storyforge:voices:chapter`:
  - `chapter.style.voice.set`;
  - `chapter.tuning.saved {tuned, outside, version}`;
  - `chapter.tuning.refused {dim, reason: scene|unset|scale|range|reason}`;
  - `chapter.style.status`, `chapter.texture.saved {overrides}`, `chapter.style.conflict`.
- `book.language.removed` gains `voiceLayers`.

Server actions log under the action request's id, so a slider save and its `request` line share a `requestId`. With `LOG_LEVEL=debug`, `books.action` shows each action's op and time.

## Testing

- **Unit:** `tests/unit/voice.test.ts` covers voice ids per type, the measure list, the schema limits, offsets, targets, version numbers, the diff and the tuning rule.
- **Integration:**
  - `voices.test.ts`, which includes versions, the book-profile language removal and removed chapters not blocking deletion;
  - `chapter-style.test.ts`;
  - `author-library.test.ts`;
  - `voices-access.test.ts` (the second author of `twoUsers()` on all 21 functions, plus ids from another book);
  - `log-hygiene.test.ts`.
- **E2E:** `tests/e2e/voices.spec.ts` (5 tests).
- **Helper:** `tests/integration/voice-helpers.ts` builds Author Library input.

## Known gaps

- Slider tips show the pole, not the Desk's sample sentence for each score (the framework has no sample sentences yet).
- Blending the Author Library into a profile, Claude-drafted rules and test paragraphs come with the voice lab (E09). Measuring texture and moving targets by tuning (`TUNING_SHIFTS`) come with E12.
- One edit counter per voice: two tabs editing different parts of one voice conflict, and a form submitted in the instant after a slider save can see "changed elsewhere" until the page refreshes.
- Every slider save revalidates the page (a full server render). That is fine at the sizes here, but a lighter path is possible.
- History shows the newest 50 versions; older ones stay in the database.
- The Writing styles shell and `OpButton` repeat the Library shell and `ItemButton`. Folding them into shared components is a follow-up.
- Removing PT-BR from a book removes its voice layers from working copies only; restoring a layer means reverting by hand from a saved version's snapshot (there is no "restore version" action yet).
