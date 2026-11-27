## 1. Foundations

- [x] 1.1 `src/shared/texture-measures.ts`: port `TARGET_LABELS` verbatim from cowriter's `texture.py` (order kept); verify a unit test of the count and several exact labels
- [x] 1.2 `src/shared/id-scheme.ts`: `VOICE_TYPES` and the id rule per type (`NARR-`, `AUTHOR-`, `BASE-`, `CHAR-…-SPEECH`, `DOC-`, 3–40 chars), with hints; verify unit tests for each type and the bad ids from the spec
- [x] 1.3 `src/shared/voice.ts`: the strict zod `VoiceContent` schema with every limit (dims, rules, references and weights, texture, layers, offsets only on 4/5/6/7/11 with ±1 and a reason, texture targets keyed by label, size cap), `emptyContent()`, `nextVersion()`, canonical hash input, `diffVoices()`, `chapterValue()`, `checkTuning()`; verify unit tests (base outside range, range width kept when the base moves, offsets refused, 0.9 → 0.10, major → 1.0, diff output, every tuning refusal reason)

## 2. Database

- [x] 2.1 `src/server/db/schema/voices.ts` (`voice`, `voice_version`, `chapter_style`, `chapter_voice_setting`, `author_library_entry`; cascades, RESTRICT on the voice in use, unique and expression indexes, check constraints for status and type) exported from the schema index; verify `npm run db:generate` produces `0004_voices` and migrate applies to dev and test databases

## 3. Domain module

- [x] 3.1 `src/server/voices/voices.ts`: create (empty or copy), list, get, profile fields, one dimension, rule sets (add, edit, reorder, remove), references, neighbours and open decisions, texture, one language layer, texture-target rows; versioned writes with `Conflict`; limits in the lock; verify `tests/integration/voices.test.ts`
- [x] 3.2 `src/server/voices/versions.ts`: save version (unchanged refused, 500 limit, major/minor), history with diffs; verify integration tests incl. the spec's dimension-diff scenario
- [x] 3.3 Delete a voice: refused while in use (with the chapter count), cascades versions and settings; "Used in" for chapters and characters; verify integration tests
- [x] 3.4 `src/server/voices/chapter-style.ts`: voice in use (types allowed, voice from another book refused), settings per voice kept across switches, tuning with `checkTuning`, overrides and reason, status, reset, texture overrides; verify `tests/integration/chapter-style.test.ts`
- [x] 3.5 `src/server/voices/author-library.ts`: CRUD, unique names, 31 scores with reasons, limit, link stripping from voices' working copies on delete; verify `tests/integration/author-library.test.ts`
- [x] 3.6 `removeLanguage` strips voice layers from working copies in the same transaction (snapshots untouched) and the warning names voice layers; verify the modified book-profile integration scenario

## 4. Pages and UI

- [x] 4.1 Writing styles tab in the top bar (Concept · Library · Writing styles · Chapters · Profile); `styles/[section]` routes with `?sel=` and `&part=`; panel switcher, voice list, New voice (empty or copy), empty states; verify in the browser
- [x] 4.2 `src/client/dim-slider.tsx` in edit and tune modes (track, five dots, band, ring, thumb, hover/focus tip, keyboard, disabled scene dims, edge hint, override toggle) with styles in `globals.css` (light and dark); verify in the browser against `ch.png`
- [x] 4.3 Voice page: header (version chip, changed-since chip, Save version with change-log line and major checkbox), Profile part (tags, literacy note, groups A–G with "n/7 set" and the edit-mode sliders, notes, range selects), save queue for sliders; verify in the browser
- [x] 4.4 Rules part (four sets with add, edit, reorder, remove; reference authors with weights total and Author Library link; neighbours; open decisions) and Texture part (blend, caps, guidance); verify in the browser
- [x] 4.5 Language layer parts (one per book language, in order; offsets form; texts; language rules; texture targets table with the measure select; function-word profile; reference paragraph; "not written yet" / "not measured yet"); verify in the browser
- [x] 4.6 History part (versions newest first with number, date, change-log line, dimension diffs, changed sections) and voice deletion with confirmation and the in-use refusal; verify in the browser
- [x] 4.7 Author Library section (list with "n of 31 scores", entry form with tags, portrait, source, scores by group with reasons, delete); verify in the browser
- [x] 4.8 Chapters tab: Writing style section in the chapter panel (voice select, status, reason, reset, tuning sliders, texture overrides) and the voice id on chapter cells; verify in the browser
- [x] 4.9 Character Bible: speech-voice datalist in the entry form, link or "no voice yet" on the entry page and panel; verify in the browser
- [x] 4.10 Desk look check: Writing styles and the chapter panel at 1300 px light and dark and at 375 px, compared with `lab.png` and `ch.png`; verify screenshots

## 5. Observability

- [x] 5.1 `storyforge:voices` and `storyforge:voices:chapter` loggers with the events from design.md (ids, kinds and counts only), `voiceLayers` on `books.language.removed`, `voice.diff` at debug; verify in a manual run that a slider save, a version save and a tuning refusal each log their line with the page request's `requestId`
- [x] 5.2 Review every new log call for names, rule texts, notes, reasons, change-log lines, portraits and paragraphs; verify with the extended sentinel log test

## 6. Tests

- [x] 6.1 Unit: `id-scheme` voice ids, `texture-measures`, `voice` (schema limits, offsets, targets, version numbers, diff, tuning rule), all in `tests/unit/voice.test.ts`; verify green
- [x] 6.2 Integration: `voices.test.ts` (versions and the book-profile language removal included), `chapter-style.test.ts`, `author-library.test.ts`, the character link through `getVoice` used-in (the link itself in e2e), `voices-access.test.ts` (`twoUsers` across every new function, plus ids from another book), and the voices flow in `log-hygiene.test.ts`; verify green
- [x] 6.3 E2E: `tests/e2e/voices.spec.ts` (create a narrator and a speech voice, set dimensions, add a rule, an offset and a texture target, save two versions and see the diff, Author Library entry, chapter voice and tuning with an override and a reason, switch and switch back, character link); verify green
- [x] 6.4 Security checks from design.md, each covered:
  - A01: other author and foreign ids on every function (`voices-access.test.ts`);
  - A03: audit clean, no new dependencies (test-plan row);
  - A05: texts rendered as text, so a sentinel `<script>` in a rule shows as text (e2e) and `grep dangerouslySetInnerHTML` finds nothing; unknown measure labels refused (unit);
  - A06: voice, version, entry and list limits and the content size cap (integration);
  - A08: strict schema refuses unknown keys and snapshots have no update path (unit + integration);
  - A09: sentinel test;
  - A10: conflict writes nothing, an in-use delete is refused, a narrowed range keeps chapter values (integration);

  verify each listed test passes
- [x] 6.5 Run the full suite (`npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`) and execute test-plan.md; every row `pass`

## 7. Docs

- [x] 7.1 Write `doc/voices.md` (findability header: files, entrypoints, loggers, events, specs; how it works; the cowriter mapping for E07; known gaps such as no sample sentences on slider tips and no blend until E09), add it to `doc/README.md`, and add the voices conventions to `openspec/config.yaml` context; verify `grep -l "src/server/voices" doc/*.md` finds the doc
