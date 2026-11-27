## Automated tests

Prerequisites: Postgres up (`docker-compose up -d`) and `npm run db:migrate`. E2E also needs `npm run build` and Playwright's Chromium.

- Command: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`

**Unit tests** (all in `tests/unit/voice.test.ts`)
- voices / "Id does not match the type" (the id rule per type, hints)
- voices / "Texture targets": the fixed list (count, exact labels, case-insensitive match)
- voices:
  - "Base outside the range", "Moving the base keeps the range width";
  - "Offset refused" (with the message), "Unknown measure or bad range";
  - "Weights that do not add up" (total computed);
  - version numbering (0.9 → 0.10, major → 1.0);
  - "Dimension diff" (incl. a first version and note-only changes);
  - the strict schema refuses unknown keys and bad layer keys.
- chapter-writing-style (`checkTuning`) / "Tune inside the range", "Slider stops at the range", "Override needs a reason", "Scene dimension locked", "Range narrowed later"; texture overrides

**Integration tests**
- `tests/integration/voices.test.ts` → voices:
  - "Create a narrator", "Id does not match the type", "Duplicate id", "Copy a voice", "Edit the profile", "Set a dimension";
  - "Add and reorder rules", "Write the texture section", "Weights that do not add up";
  - "Offset on an allowed dimension", "Offset refused", "New book language", "Add a target";
  - "Save the first version", "Nothing to save", "Dimension diff", "Stale edit";
  - "Delete a voice in use", "Delete an unused speech voice";
  - the voice limit, the 21st rule, a link to another book's author, snapshots unchanged by later edits, book delete cascading.
  - Also book-profile / "Remove a language with voice layers" (versions keep their layer).
- `tests/integration/chapter-style.test.ts` → chapter-writing-style:
  - "Pick a voice", "Speech voices are not offered";
  - "Switch and switch back", "Settle the tuning";
  - "Tune inside the range", "Slider stops at the range", "Override needs a reason", "Scene dimension locked", "Range narrowed later";
  - "Add an override", "Bad override";
  - a stale setting version.
- `tests/integration/author-library.test.ts` → author-library / "Empty library", "Add an author", "Bad score or duplicate name", "Delete a linked author"; entry limit
- `tests/integration/voices-access.test.ts` → voices / "Another author's voice", chapter-writing-style / "Another author's chapter", author-library / "Another author's library": all 21 new functions called as the second author of `twoUsers()`, plus voice, chapter and entry ids from another book
- `tests/integration/log-hygiene.test.ts` (extended) → sentinel text in voice names, rules, notes, reasons, change-log lines, portraits, offsets, targets and reference paragraphs never appears in logs; the voices events are present
- character-bible / "Linked speech voice": `getVoice` lists the character under "Used in" (`voices.test.ts`); the link itself is in the E2E test

**E2E tests**
- `tests/e2e/voices.spec.ts` (5 tests) → voices / "Open a voice", "No voices yet"; author-library / "Empty library", "Add an author"; the author flow:
  - a bad id refused, then created;
  - dimensions set and moved;
  - a rule whose title looks like a script shown as text;
  - weights totalling 80 % with the note;
  - an offset; a bad target refused, then added;
  - two versions and the diff;
  - chapter voice and tuning with the range hint, an override refused without a reason, then saved and marked outside;
  - a scene dimension disabled;
  - character-bible / "Linked speech voice".
- Existing E00–E03 suites stay green.

## Interactive cases

| ID | Scenario | Steps | Expected | Tool | Result |
|----|----------|-------|----------|------|--------|
| T1 | voices: Writing styles tab | Open a book, click Writing styles, switch Voices / Author Library, select a voice and a part, reload | Tab in Desk order (Concept · Library · Writing styles · Chapters · Profile); panel switcher and list; selection and part kept after reload | playwright | pass (in-app browser 2026-11-27; `voices.spec.ts` asserts the tab and `aria-current`) |
| T2 | voices: Create and identity | Create `NARR-KING` (narrator), `CHAR-LUZIA-SPEECH` (character speech), a copy `NARR-KING-2`; try `LUZIA-SPEECH` as character speech and a duplicate id | Listed with mono ids and `· draft`; copy has the same content and no versions; bad and duplicate ids refused with the expected form | playwright | pass (copy `NARR-KING-2` had dimension 1 at 5 (4–5) and "no version yet"; bad id refused with `CHAR-LUZIA-SPEECH` in `voices.spec.ts`; duplicate in `voices.test.ts`) |
| T3 | voices: Thirty-one dimensions | Set 1 to base 4, range 3–5 with a note; move the base of a 2–4 dimension to 5; try base 2 with range 3–5 | Band and ring as set; "n/7 set" updates; range moves to 4–5; invalid value refused, previous kept | playwright | pass (Set → 3 (2–4), moved to 5 → 5 (4–5), "1/4 set"; the range selects disable values the base excludes, and the server refusal is in `voices.test.ts`) |
| T4 | voices: Rules, references, texture | Add two voice rules and reorder; two reference authors at 50 and 30; a texture blend, three caps, two guidance items | Numbered in the new order; total 80 % with the note; texture kept after reload | playwright | pass (rules and 80 % note in `voices.spec.ts`; reorder and texture in `voices.test.ts`) |
| T5 | voices: Language layers | Book with EN and PT-BR: EN offset +1 on 4 with a reason; try +2 on 4 and +1 on 12; add a texture target with range 11–17; add a reference paragraph | Offset listed; bad offsets refused with the message; target row in the table; empty PT-BR layer says not written / not measured yet | playwright | pass (offset and target in `voices.spec.ts`, bad range refused with its message; the offset form only offers 4, 5, 6, 7 and 11 with ±1, and the server refusals are in `voices.test.ts`; PT-BR part shows "not written yet" and "Not measured yet") |
| T6 | voices: Versions | Save "First profile"; change dimension 5 and a rule; save "Longer sentences"; save again without changes; save a major version | History 0.2 then 0.1 with the dimension diff and "Voice rules"; unchanged save refused; major gives 1.0 | playwright | pass (0.1 → 0.2 with "5 Sentence length and rhythm: not set → 3 (2–4)" and "changed since 0.1" in `voices.spec.ts`; unchanged refusal and 1.0 in `voices.test.ts`) |
| T7 | voices: Stale edit | Open the same voice in two tabs, save in one, then save in the other | Second save refused with the reload message; first kept | playwright | pass (second tab: "This changed elsewhere. Reload to see the latest version."; `voice.conflict` logged) |
| T8 | author-library: Entries | Add "Stephen King" with 18 scores and reasons and a portrait; try a score of 6 and a duplicate "stephen king"; link him in `NARR-KING`'s references; delete the entry | "18 of 31 scores"; refusals shown; after delete `NARR-KING` keeps the name and weight, unlinked | playwright | pass ("The Body · 2 of 31 scores" in `voices.spec.ts`; the score select only offers 1–5; refusals and unlinking in `author-library.test.ts`) |
| T9 | chapter-writing-style: Voice and tuning | Select chapter 01, pick `NARR-KING`; move 8 inside its range; try past the range; override with no reason, then with a reason; view 28 | `4 (+1)`; slider stops with the Desk hint; override refused, then saved and marked outside; 28 disabled with the note; cell shows `NARR-KING` | playwright | pass (in-app browser: "Tuning: Narrative distance -1", "Limited to 4–5 in a chapter…"; override path and 28 in `voices.spec.ts`) |
| T10 | chapter-writing-style: Switch, status, texture | Switch chapter 01 to `NARR-KING-2` and back; mark settled; add the override "Sound words per 1,000" = 4.5 (3–6); reset to voice base | Settings restored after switching back; settled after reload; override listed; reset clears the tuning | playwright | pass ("No tuning" on `NARR-KING-2`, "Narrative distance -1" back on `NARR-KING`; settled; "Sound words per 1,000 = 4.5 (3–6)"; reset → "No tuning: the voice's base values") |
| T11 | chapter-writing-style: Range narrowed | Narrow `NARR-KING`'s range on a tuned dimension after T9 | Chapter 01 keeps its value, shown as outside the range | playwright | pass (dimension 1 tuned to 4, range narrowed to 5–5: "4 (-1) outside the range", tuning line unchanged) |
| T12 | voices: Delete rules | Delete `NARR-KING` while chapter 01 uses it; delete `CHAR-LUZIA-SPEECH` while Luzia points at it | First refused naming one chapter; second deleted and Luzia shows "no voice yet" | playwright | pass ("One chapter uses this voice. Give it another voice first."; unused `NARR-KING-2` deleted from the page; the speech-voice case in `voices.test.ts`) |
| T13 | character-bible: Speech voice link | In Luzia's form pick `CHAR-LUZIA-SPEECH` from the suggestions; open her page; follow the link | Code shown as a link that opens the voice; "Used in" on the voice lists Luzia | playwright | pass (`voices.spec.ts`) |
| T14 | book-profile: Remove a language with voice layers | Remove PT-BR from the Profile after T5 | Warning names voice layers; voices keep EN and show no PT-BR layer; History snapshots unchanged | playwright | pass (warning in the Profile names "its language layer in every voice"; the removal itself in `voices.test.ts`, not run on the demo book to keep its PT-BR titles) |
| T15 | Desk look | Writing styles and the chapter panel at 1300 px light and dark and at 375 px; compare with `lab.png` and `ch.png` | Desk top bar, voice list, slider track, band, ring and dots; no horizontal scroll at 375 px | playwright | pass (dark and light at 1300 px; 375 px: no page scroll on Profile, Rules, EN, History, Author Library and the chapter panel, after fixing the score rows) |
| T16 | Security: dependencies and rendering | `npm audit --omit=dev --audit-level=high`; `grep -r dangerouslySetInnerHTML src/`; a rule text `<script>alert(1)</script>` | No high advisories, no new dependencies; no matches; the rule shows as text | console | pass (4 moderate, none high; package files unchanged; 0 matches; the script-like title rendered as text in `voices.spec.ts`) |
| T17 | CI | Push `epic/e04-voices` (with the author's OK) | All CI jobs green | manual | pass (run 46052698082: check and image green; 53 test files incl. the S3 contract, e2e green) |

## Observability checks

- [x] `voice.created {voiceId, type, copied}` and `voice.saved {voiceId, part, version, ms}` during T2–T5
- [x] `voice.refused` (warn) with `part` and `reason` for the bad offsets in T5, with no text in the line (sentinel test)
- [x] `voice.version.saved {voiceId, number, dimsChanged, sectionsChanged}` and `voice.version.refused {reason: unchanged}` in T6 (integration and sentinel tests)
- [x] `voice.conflict {voiceId}` (warn) in T7
- [x] `author.entry.deleted {entryId, linksCleared}` in T8 (`author-library.test.ts`)
- [x] `chapter.style.voice.set`, `chapter.tuning.saved {tuned, outside}` and `chapter.tuning.refused {dim, reason}` in T9; the tuning save shares its `requestId` with the server action's `request` line (dev log 2026-11-27)
- [x] `voice.delete.refused {voiceId, chapters}` in T12; `book.language.removed` with `voiceLayers` in T14 (`voices.test.ts`)
- [x] Across T1–T14, the log contains none of the names, rules, notes, reasons, change-log lines or paragraphs typed (grep of `logs/app.log` on 2026-11-27)

## Exit criteria

- [x] Automated tests green (455 unit + integration with `S3_TEST_ENDPOINT`, 27 e2e)
- [x] All interactive cases `pass`
- [x] Observability checks visible
- [x] No known regressions in previously closed epics (E00–E03 suites and their e2e)
