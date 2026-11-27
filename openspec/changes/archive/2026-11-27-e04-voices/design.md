## Context

E02 and E03 left the patterns this epic reuses:
- `ownedBook` / `withBook` with `childIn` for every child row;
- versioned saves (`UPDATE … WHERE version`) and `bookAction` / `itemAction` error mapping;
- `ActionForm` (keeps values the server refuses), `PanelNew`, `LibraryShell`-style panels;
- the Manuscript Desk look (top bar tabs, left settings panel, mono accent ids);
- `src/shared/framework.ts`: the five tags, 31 dimensions with poles, `LANGUAGE_SENSITIVE` (4, 5, 6, 7, 11) and `SCENE_LEVEL` (19, 20, 27–30).

The character entry already stores `speech_voice_code` in the voice code form.

Cowriter was read for this design:
- `books/grandgrandfather/voices/NARR-KING/NARR-KING.md` and `00-voice-index.csv`;
- `chapter-NN.md` and `chapter-writing-styles.csv`;
- `00-author-library.md`;
- the `voice-generator` and `book-voices` skills;
- `texture.py` (`TARGET_LABELS`, `TUNING_SHIFTS`);
- the Desk's Writing styles tab and chapter tuning panel (`lab.png`, `ch.png`).

What cowriter does:
- A voice file holds the header, tags, a dimension table (`| 1 Distance | 4 | 3-5 | note |`), rule lists, Texture, one `## Language layer: <CODE>` per language and a change log.
- A chapter file holds Status, Tuning (offsets by dimension name), Texture overrides and a Reason.
- The Desk clamps tuning sliders to the range. The PRD (FR-21) asks for an explicit override with a reason instead; this design follows the PRD.

## Goals / Non-Goals

**Goals:**
- Hold everything a cowriter voice file holds, so E07 can round-trip it, with structure only where something checks or addresses it: dimensions, offsets, texture targets, rules, references and weights.
- Explicit, numbered versions with a dimension diff. E06 paragraphs reference a version row.
- Desk-style editing: the Writing styles tab with a voice list in the panel, and the Desk's dimension slider (five points, band, ring) reused for chapter tuning in the Chapters panel.

**Non-Goals:**
- The blend, Claude rules drafting and test paragraphs (E09).
- Texture measurement and `TUNING_SHIFTS` (E12).
- Scene-card values (E05), paragraphs and drafts (E06), import and export (E07).
- Rich text in voices: every voice text is plain multi-line text, as the Markdown file has it.

## Decisions

1. **Writing styles tab.** Routes are `/books/[bookId]/styles/[section]`, where section is `voices` or `authors`, with `?sel=<id>`. A voice also takes `&part=`, one of `profile`, `rules`, `texture`, `lang-<CODE>` or `history`. The top bar becomes Concept · Library · Writing styles · Chapters · Profile.
   - **Panel (Desk "Stage 1"):**
     - the section switcher (`.seg`);
     - the voice list (mono id `· draft`, name below; selected with an accent border);
     - New voice: id, name, type, and empty or "Copy of <ID>";
     - the selected voice's name, type, status, "Who and when" and "Based on".
   - **Main area:**
     - the voice header: eyebrow, serif h1 `<ID>`, version chip `0.3` or "no version yet", a "changed since 0.3" chip, and Save version (change-log line, major-version checkbox);
     - part tabs: Profile (tags, literacy note, the 31 dimensions in groups A–G as `<details>` with "n/7 set"), Rules (four sets, plus reference authors, neighbour voices, open decisions), Texture, one tab per language layer, and History.
   - **Author Library:** the panel lists entries ("name · work · 18 of 31 scores"); the main area shows the entry form with the 31 scores by group.
   - Alternative: put the 31 dimensions in the panel as the Desk does. Rejected because storyforge's main area is free until the voice lab (E09) and the dimension notes need width; the slider component is the same one the panel uses for chapter tuning.
2. **Tables** (`src/server/db/schema/voices.ts`, migration `0004_voices`). Every row has `book_id → book ON DELETE CASCADE`.
   - **`voice`:** `id, book_id, code, type, name, status, content jsonb, content_hash, version int, created_at, updated_at`. Unique `(book_id, code)`; `code` is never updated.
     - `content` is the working copy: who and when, based on, tags, literacy note, dimensions, references, neighbours, open decisions, the four rule sets, texture, and the layers keyed by language code.
     - `version` is the edit counter for conflicts.
     - `content_hash` is the sha256 of the canonical JSON of name, status and content. "Changed since" compares it with the last version's hash.
   - **`voice_version`:** `id, voice_id → voice ON DELETE CASCADE, book_id, major, minor, change_log, snapshot jsonb, content_hash, created_at`. Unique `(voice_id, major, minor)`. The snapshot holds name, status, type and content, and is immutable.
   - **`chapter_style`:** `chapter_id pk → chapter ON DELETE CASCADE, book_id, voice_id → voice ON DELETE NO ACTION null`. NO ACTION rather than RESTRICT: it is checked at the end of the statement, so deleting a book (which cascades to both voices and chapter styles in one statement) still works, while deleting a voice in use directly still fails.
   - **`chapter_voice_setting`:** `chapter_id → chapter ON DELETE CASCADE, voice_id → voice ON DELETE CASCADE, book_id, tuning jsonb {dim: offset}, overrides int[], reason, status to_settle|settled, texture jsonb [{measure, target, low, high}], version, updated_at`. Primary key `(chapter_id, voice_id)`.
   - **`author_library_entry`:** `id, book_id, name, work, tags jsonb {person, addressedTo, form, literacy}, portrait, source, scores jsonb (31 × {score, reason} | null), created_at, updated_at`. Unique `(book_id, lower(name))`.
   - Why a jsonb working copy rather than tables per rule or dimension: a voice is read and versioned as a whole, snapshots need the same shape, and E07 maps it to one file. Each write parses the result with one zod schema, so the shape is enforced at the boundary.
3. **`src/shared/voice.ts`** holds what both sides need:
   - the zod `VoiceContent` schema with every limit from the spec (strict objects, so unknown keys are refused);
   - `VOICE_TYPES` and the id rule per type (also in `id-scheme.ts`);
   - `emptyContent()`;
   - `nextVersion({major, minor}, major?)`;
   - `diffVoices(a, b)`, which returns the changed dimensions as old → new plus the names of changed sections;
   - `chapterValue(dim, offset)`;
   - `checkTuning(voiceDims, change, setting)`.

   Pure and unit-tested. `src/shared/texture-measures.ts` ports `TARGET_LABELS` verbatim from `texture.py` (fetched at code time).
4. **Edits.**
   - Each server action changes one part of the working copy: profile fields, one dimension, a rule set, references, texture, one layer, or a texture-target row. The action:
     1. takes the voice id and expected `version`;
     2. locks the book (`withBook`);
     3. patches `content` and parses it with `VoiceContent`;
     4. recomputes `content_hash` and bumps `version`.
   - A stale `version` gives `Conflict` ("This voice changed in another tab. Reload to see it."). Text forms use `ActionForm`.
   - Dimension sliders save on change through a small client queue: one call in flight, the latest value wins, and the next call carries the new version.
   - Rules reorder with up/down buttons in the same action family. This is not `ITEM_OPS`, because rules are inside jsonb.
5. **Versions.**
   - `saveVersion(actor, voiceId, {changeLog, major})` runs in the lock. It refuses when `content_hash` equals the last version's hash, refuses past 500 versions, and inserts the next number with the snapshot.
   - History reads the snapshots newest first and diffs each one with the one before (the first is diffed against empty content, so it lists only the dimensions that are set).
   - E06 references `voice_version.id`.
6. **Chapter writing style.**
   - The Chapters tab panel, for a selected chapter, gains a Writing style `<details open>` section under the chapter's fields:
     - a voice select (narrator, author, base voice and document types);
     - status buttons (to settle / settled);
     - the reason, and Reset to voice base;
     - groups A–G with tuning sliders;
     - texture overrides (a list and an add row with the measure select).
   - Picking a voice upserts `chapter_style` and creates the setting row if it is missing. Other voices' rows stay, so switching back restores them.
   - **Tuning rule** (`checkTuning`), applied only to the dimensions the request changes; existing values the voice has since moved out of range are shown as outside, not refused. A change is refused when:
     - the dimension is a scene dimension;
     - the voice has not set it;
     - the value would leave 1–5;
     - the value leaves the range without being in `overrides`;
     - `overrides` is non-empty while the reason is empty. Clearing the reason is refused for the same reason.
   - Chapter cells show the voice id in mono.
7. **`DimSlider`** (`src/client/dim-slider.tsx`). A native `<input type="range">` for the keyboard and accessibility, with the Desk's drawn track over it: five `.dot`s, the range `.band`, a base `.ref` ring and an accent thumb.
   - **Edit mode** (voice): the base moves over 1–5 and the range keeps its width, clipped. The range ends are edited with two small selects.
   - **Tune mode** (chapter): `min` and `max` are the voice range. An "Override" toggle widens them to 1–5 and marks the dimension. Reaching the edge shows the Desk hint: "Limited to lo–hi in a chapter. To go further, change the voice in Writing styles."
   - Hovering or focusing a point shows "Name · k · pole". Cowriter's sample sentences are not in the framework, so poles only.
   - Scene dimensions render `disabled` with the note. Styles go in `globals.css` with tokens, light and dark.
8. **Links.**
   - **Character entry:** the speech-voice field gets a `<datalist>` of the book's character and base speech voice ids. The entry page shows the code as a link to `/styles/voices?sel=<voiceId>` when the voice exists, or a "no voice yet" chip.
   - **Voice page:** "Used in" lists chapters (narrators) or characters (speech voices) by code.
   - **References:** a reference or blend author may carry an `authorId`. Deleting an Author Library entry strips that id from every voice's working copy in the same transaction; snapshots keep it, and the renderer treats unknown ids as unlinked.
9. **Languages.** Layers are keyed by language code, and a missing key means an empty layer, so adding a language needs no write. `removeLanguage` also deletes the key from each voice's `content.layers` and rehashes, in the same transaction as titles and lexicon. Snapshots are untouched. The removal warning names voice layers.
10. **Clean-up.** Every new row cascades from `book` (and so from account deletion through E01's purge). There are no files and no new purge step. Deleting a voice is refused while a chapter that is not removed uses it (checked in the domain with a count for the message, with the NO ACTION foreign key as the backstop). Chapters removed in the outline lose the voice with it. Its settings and versions cascade.
11. **Module** `src/server/voices/`: `voices.ts`, `versions.ts`, `chapter-style.ts`, `author-library.ts`, `log.ts`. Limits are checked in the locked transaction:
   - 50 voices per book;
   - 500 versions per voice;
   - 100 Author Library entries per book;
   - list sizes per the spec;
   - the serialized `content` capped at 256 KB.

## Observability

- **Loggers:** `storyforge:voices` (voices, versions, Author Library) and `storyforge:voices:chapter` (chapter writing style). Every line has `requestId`, `userId`, `bookId` and ids.
- **Never logged:** names, rule texts, notes, reasons, change-log lines, portraits, reference paragraphs or measure targets.
- **Events:**
  - `voice.created {voiceId, type, copied}`;
  - `voice.saved {voiceId, part, version, ms}`;
  - `voice.conflict {voiceId}` (warn);
  - `voice.refused {voiceId, part, reason}` (warn, for validation refusals by kind);
  - `voice.version.saved {voiceId, number, dimsChanged, sectionsChanged}` (counts);
  - `voice.version.refused {voiceId, reason: unchanged|limit}`;
  - `voice.deleted {voiceId}`;
  - `voice.delete.refused {voiceId, chapters}`;
  - `voices.limit {kind, limit}`;
  - `chapter.style.voice.set {chapterId, voiceId}`;
  - `chapter.tuning.saved {chapterId, voiceId, tuned, outside, version}`;
  - `chapter.tuning.refused {chapterId, voiceId, dim, reason: scene|unset|scale|range|reason}`;
  - `chapter.style.status {chapterId, voiceId, status}`;
  - `chapter.texture.saved {chapterId, voiceId, overrides}`;
  - `author.entry.created|updated|deleted {entryId, scored, linksCleared?}`;
  - the existing `books.language.removed` line gains `voiceLayers` (count).
- **Correlation:** request ids from E00. Server actions log under the page request's id, as in E02 and E03.
- **Debug:** `LOG_LEVEL=debug` adds `books.action` timing (from `bookAction`) and `voice.diff {voiceId, ms}` when history is built.
- **Metrics:** none new.

## Security

Rule files in `.claude/rules/security/` that apply:

- **owasp-2025.md**
  - **A01 Broken Access Control:** `ownedBook` + `childIn` for voices, versions, chapters, settings and Author Library entries. A voice id from another book is refused when picked for a chapter. `twoUsers()` tests cover every new domain function and the character link.
  - **A02 Misconfiguration:** nothing new to configure; no new routes outside the authenticated app.
  - **A03 Supply chain:** no new dependencies; `npm audit --omit=dev --audit-level=high` stays clean.
  - **A05 Injection and XSS:**
    - all voice texts are plain text rendered as React text nodes (no HTML, no Markdown rendering);
    - Drizzle parameterised queries only; jsonb is written through parameters, never by string building;
    - the measure select only offers the fixed labels, and the server checks them again.
  - **A06 Insecure design:** limits on voices, versions, entries, list sizes and the serialized content size; the version limit stops unbounded snapshot growth.
  - **A08 Integrity:** jsonb is parsed with strict zod schemas on write. Snapshots are immutable (no update path).
  - **A09 Logging:** ids, kinds and counts only; the log-hygiene sentinel test is extended to voice texts, reasons, change-log lines and portraits.
  - **A10 Exceptional conditions:**
    - conflicts and refusals fail closed (nothing written);
    - voice deletion is refused while a chapter uses the voice;
    - a range narrowed later never silently changes a chapter's values.
- **typescript.md:** zod at every action boundary (ids as uuids, dims as integers 1–31, offsets as integers); string-literal unions for types, statuses and parts; no `as` on untrusted data.
- **react.md:** no `dangerouslySetInnerHTML`; voice links are built from ids only.
- **ai-security.md:** not applicable (no Claude calls). Noted for E09/E11: voice rules and layers will enter prompts as delimited data, never as instructions.
- **docker.md / github-actions.md:** unchanged.

## Risks / Trade-offs

- [One edit counter per voice means two tabs editing different sections conflict] → A clear reload message, as E02's Concept does. Voices are edited by one author at a time.
- [jsonb hides structure from SQL] → Nothing queries inside it except link stripping and language removal, both done in code under the book lock; the zod schema is the contract.
- [Snapshots grow (up to 500 × 256 KB per voice in the worst case)] → Typical voices are 20–60 KB; limits bound the worst case; E14 can add operator views.
- [Desk clamps while the PRD asks for overrides] → Follow the PRD (explicit override + reason), keep the Desk's hint wording, and mark overrides clearly.
- [Texture labels must match cowriter exactly for E07/E12] → Port `TARGET_LABELS` verbatim from `texture.py` at code time, with a unit test of the count and a few exact strings.
- [Characters link by code, not by FK] → Codes never change after creation, so the link is stable; a deleted voice leaves the code with "no voice yet", which is what cowriter files do.

## Migration Plan

New tables only (`0004_voices`); existing rows are unchanged. Deploy: migrate, then start web and worker as usual. Rollback: revert the merge and drop the five tables (no files involved).

## Open Questions

None that change the specs. The version semantics (explicit Save version with `0.1` steps) are presented at CP3 for the author's confirmation.
