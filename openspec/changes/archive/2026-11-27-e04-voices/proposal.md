## Epic

E04 - Voices & chapter writing styles (see [EPICS.md](../../../EPICS.md#e04--voices--chapter-writing-styles))

## Why

In cowriter every chapter is written in a voice. A voice is defined on the fixed 31-dimension framework. Each chapter picks one voice and tunes it within the voice's ranges (PRD FR-17–21, US-12, US-14).

Later epics depend on these voices:
- scene cards check their shape values against the chapter voice's range and list characters with their speech voices (E05);
- drafts are kept per narrator voice, and paragraphs record a voice version (E06);
- import and export move `voices/` (E07);
- the voice lab blends Author Library scores (E09);
- drafting and rewriting brief Claude with the voice, tuning and texture (E11, E12).

storyforge needs voices before the plan and the drafts.

## What Changes

- **Writing styles tab** in the book's top bar, in the Desk's slot: Concept · Library · Writing styles · Chapters · Profile. The left panel switches between two sections, **Voices** and **Author Library**, and lists the section's items. The main area shows the selected item.
- **Voices.** A voice has:
  - an id in cowriter's scheme (`NARR-`, `AUTHOR-`, `BASE-`, `CHAR-…-SPEECH`, `DOC-`), fixed once created;
  - a name, type (narrator, author voice, base voice, base speech, character speech, document) and status (draft, active, retired);
  - "Who and when" and "Based on";
  - the five tags (narrative person, addressed to, form, literacy, language) from `src/shared/framework.ts`;
  - the **31 dimensions** in groups A–G. Each has a base (1–5, or not set yet), a range (min–max around the base) and a note. They are edited with Desk-style sliders: five points, a shaded range band and pole labels.
- **Voice content**, in sections:
  - reference authors (core) with weights;
  - neighbour voices;
  - four rule sets (voice rules, conveying feeling, narrative technique, scene architecture), each an ordered list of rules with a title, why, do and don't;
  - **Texture**: a blend of model authors with weights, pattern caps and writer guidance;
  - one **language layer** per book language: references with weights; offsets of ±1 only on dimensions 4, 5, 6, 7 and 11, each with a reason; vocabulary; phrase-building; address and dialogue; literacy markers; language rules; a **texture targets** table keyed by cowriter's measure labels; the function-word profile; a reference paragraph;
  - open decisions.
- **Versions.** Edits change the voice's working copy. **Save version** creates a numbered version (`0.1`, `0.2`, … or the next whole number) with a change-log line and a snapshot. The history lists versions with their change-log line and the dimensions that changed. A voice in use by a chapter cannot be deleted.
- **Chapter writing style**, in the Chapters tab's panel for a selected chapter (as the Desk's side panel):
  - the voice in use;
  - for each voice the chapter has used, its tuning (offsets from the base per dimension), a reason, a status (`to settle` or `settled`) and texture overrides.
  - Sliders stay inside the voice's range. A value outside is an explicit override and needs a reason.
  - Dimensions 19, 20 and 27–30 are read-only here (scene cards set them in E05).
  - Switching the voice keeps every voice's settings.
- **Speech voices for characters.** A Character Bible entry's speech-voice code links to the book's voice with that id. When no voice has that id, the entry shows "no voice yet". The character form offers the book's speech voices.
- **Author Library**, per book. Each reference author has:
  - name, work, the four descriptive tags, a portrait (style, what to read, what it suits) and a source;
  - 31 scores (1–5 or not scored), each with an optional one-line reason.
  - The link to a public author waits for E09.
- **Fixed texture measures.** The measure labels from cowriter's `texture.py` (`TARGET_LABELS`) live in code, beside the framework. Measuring waits for E12.
- **Language removal** also removes that language's layer from every voice's working copy. Saved versions keep their snapshots.
- **New tables:** `voice`, `voice_version`, `chapter_style`, `chapter_voice_setting`, `author_library_entry`. All cascade from `book`.

## User Stories

- **US-1** As an author, I want to create and edit voices (id with the `NARR-`/`AUTHOR-`/`BASE-`/`CHAR-…-SPEECH`/`DOC-` scheme, type, tags, 31 dimensions with base/min/max/note), so that a voice is defined exactly as in cowriter.
  - Acceptance: framework-driven editor (groups A–G, pole labels, range bands); validation base within min–max, 1–5.
- **US-2** As an author, I want rule sets, the Texture section and one language layer per book language (references, offsets ±1 on 4/5/6/7/11 only, vocabulary, phrase-building, address, literacy markers, language rules, texture targets, reference paragraph).
  - Acceptance: offsets outside ±1 or on other dimensions are rejected; texture targets table keyed by cowriter's measure labels.
- **US-3** As an author, I want voices versioned with a change log, so that paragraphs can say which version wrote them.
  - Acceptance: saving a change creates a version; history list with diffs of dimensions.
- **US-4** As an author, I want to set each chapter's voice in use and, per voice, its tuning, reason, status and texture overrides.
  - Acceptance: sliders limited to the voice's range; outside requires a reason; 19/20/27–30 read-only at chapter level; switching the voice keeps every voice's settings; characters can be linked to speech voices.
- **US-5** As an author, I want a book Author Library (reference authors with 31 scores, reasons, portrait).
  - Acceptance: CRUD; link to a public author is optional until E09.

## Capabilities

### New Capabilities
- `voices`: voices on the fixed framework (ids, type, status, tags, 31 dimensions), rule sets, texture, language layers, texture targets, versions and change log, deletion rules.
- `chapter-writing-style`: a chapter's voice in use and per-voice tuning, reason, status and texture overrides, with range enforcement and read-only scene dimensions.
- `author-library`: the book's reference authors with tags, 31 scores with reasons, portrait and source.

### Modified Capabilities
- `book-profile`: removing a language also removes its voice language layers.
- `character-bible`: the speech-voice code links to the book's voice with that id, and the character form offers the book's speech voices.

## Impact

- **New code:**
  - `src/server/voices/`: voices, versions, chapter styles, Author Library;
  - `src/shared/voice.ts`: the voice content schema and limits, version numbering, dimension diff;
  - `src/shared/texture-measures.ts`: measure labels;
  - pages under `src/app/(app)/books/[bookId]/styles/` and a Desk-style dimension slider in `src/client/`;
  - migration `0004_voices`.
- **Changed:**
  - the book layout's tabs (Writing styles);
  - the Chapters tab panel (writing style section);
  - the character entry form and page (speech voice link);
  - `src/server/books/languages.ts` (strips voice layers);
  - `src/shared/id-scheme.ts` (voice id prefixes and types).
- **Dependencies:** none new.
- **Out of scope:**
  - blending, drafting rules with Claude and test paragraphs (the voice lab, E09);
  - the public library and links to public authors (E09);
  - texture measurement and `TUNING_SHIFTS` (E12);
  - paragraphs recording a voice version (E06 uses the version this epic creates);
  - drafts per voice (E06);
  - scene-level values (E05);
  - import and export of `voices/` (E07).
