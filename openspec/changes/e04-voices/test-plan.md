## Automated tests

Prerequisites: Postgres up (`docker-compose up -d`) and `npm run db:migrate`. E2E also needs `npm run build` and Playwright's Chromium.

- Command: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`

**Unit tests**
- `tests/unit/id-scheme.test.ts` (extended) → voices / "Id does not match the type"
- `tests/unit/texture-measures.test.ts` → voices / "Texture targets" (the fixed list: count and exact labels)
- `tests/unit/voice.test.ts` → voices:
  - "Base outside the range", "Moving the base keeps the range width";
  - "Offset refused", "Unknown measure or bad range";
  - "Weights that do not add up" (total computed);
  - version numbering (0.9 → 0.10, major → 1.0);
  - "Dimension diff";
  - strict schema refuses unknown keys and oversize content.
- `tests/unit/voice.test.ts` (`checkTuning`) → chapter-writing-style / "Slider stops at the range", "Override needs a reason", "Scene dimension locked", "Range narrowed later"

**Integration tests**
- `tests/integration/voices.test.ts` → voices / "Create a narrator", "Id does not match the type", "Duplicate id", "Copy a voice", "Edit the profile", "Set a dimension", "Add and reorder rules", "Write the texture section", "Offset on an allowed dimension", "Offset refused", "New book language", "Add a target", "Stale edit", "Delete a voice in use", "Delete an unused speech voice"; voice limit
- `tests/integration/voice-versions.test.ts` → voices / "Save the first version", "Dimension diff", "Nothing to save"; version limit; snapshots unchanged by later edits and by language removal
- `tests/integration/chapter-style.test.ts` → chapter-writing-style:
  - "Pick a voice", "Speech voices are not offered";
  - "Switch and switch back", "Settle the tuning";
  - "Tune inside the range", "Override needs a reason", "Range narrowed later", "Scene dimension locked";
  - "Add an override", "Bad override".
- `tests/integration/author-library.test.ts` → author-library / "Add an author", "Bad score or duplicate name", "Delete a linked author"; entry limit
- `tests/integration/characters.test.ts` (extended) → character-bible / "Linked speech voice", "Speech voice not created yet"
- Book-profile language tests (extended) → book-profile / "Remove a language with voice layers"
- `tests/integration/voices-access.test.ts` → voices / "Another author's voice", chapter-writing-style / "Another author's chapter", author-library / "Another author's library": every new function called as the second author of `twoUsers()`, plus voice and chapter ids from another book
- `tests/integration/log-hygiene.test.ts` (extended) → sentinel text in voice names, rules, notes, reasons, change-log lines, portraits and reference paragraphs never appears in logs

**E2E tests**
- `tests/e2e/voices.spec.ts` → voices / "Open a voice", "No voices yet", author-library / "Empty library", and the author flow across voices, versions, Author Library, chapter tuning and the character link
- Existing E00–E03 suites stay green.

## Interactive cases

| ID | Scenario | Steps | Expected | Tool | Result |
|----|----------|-------|----------|------|--------|
| T1 | voices: Writing styles tab | Open a book, click Writing styles, switch Voices / Author Library, select a voice and a part, reload | Tab in Desk order (Concept · Library · Writing styles · Chapters · Profile); panel switcher and list; selection and part kept after reload | playwright | todo |
| T2 | voices: Create and identity | Create `NARR-KING` (narrator), `CHAR-LUZIA-SPEECH` (character speech), a copy `NARR-KING-2`; try `LUZIA-SPEECH` as character speech and a duplicate id | Listed with mono ids and `· draft`; copy has the same content and no versions; bad and duplicate ids refused with the expected form | playwright | todo |
| T3 | voices: Thirty-one dimensions | Set 1 to base 4, range 3–5 with a note; move the base of a 2–4 dimension to 5; try base 2 with range 3–5 | Band and ring as set; "n/7 set" updates; range moves to 4–5; invalid value refused, previous kept | playwright | todo |
| T4 | voices: Rules, references, texture | Add two voice rules and reorder; two reference authors at 50 and 30; a texture blend, three caps, two guidance items | Numbered in the new order; total 80 % with the note; texture kept after reload | playwright | todo |
| T5 | voices: Language layers | Book with EN and PT-BR: EN offset +1 on 4 with a reason; try +2 on 4 and +1 on 12; add a texture target with range 11–17; add a reference paragraph | Offset listed; bad offsets refused with the message; target row in the table; empty PT-BR layer says not written / not measured yet | playwright | todo |
| T6 | voices: Versions | Save "First profile"; change dimension 5 and a rule; save "Longer sentences"; save again without changes; save a major version | History 0.2 then 0.1 with the dimension diff and "Voice rules"; unchanged save refused; major gives 1.0 | playwright | todo |
| T7 | voices: Stale edit | Open the same voice in two tabs, save in one, then save in the other | Second save refused with the reload message; first kept | playwright | todo |
| T8 | author-library: Entries | Add "Stephen King" with 18 scores and reasons and a portrait; try a score of 6 and a duplicate "stephen king"; link him in `NARR-KING`'s references; delete the entry | "18 of 31 scores"; refusals shown; after delete `NARR-KING` keeps the name and weight, unlinked | playwright | todo |
| T9 | chapter-writing-style: Voice and tuning | Select chapter 01, pick `NARR-KING`; move 8 inside its range; try past the range; override with no reason, then with a reason; view 28 | `4 (+1)`; slider stops with the Desk hint; override refused, then saved and marked outside; 28 disabled with the note; cell shows `NARR-KING` | playwright | todo |
| T10 | chapter-writing-style: Switch, status, texture | Switch chapter 01 to `NARR-KING-2` and back; mark settled; add the override "Sound words per 1,000" = 4.5 (3–6); reset to voice base | Settings restored after switching back; settled after reload; override listed; reset clears the tuning | playwright | todo |
| T11 | chapter-writing-style: Range narrowed | Narrow `NARR-KING`'s range on 8 to 2–3 after T9 | Chapter 01 keeps its value, shown as outside the range | playwright | todo |
| T12 | voices: Delete rules | Delete `NARR-KING` while chapter 01 uses it; delete `CHAR-LUZIA-SPEECH` while Luzia points at it | First refused naming one chapter; second deleted and Luzia shows "no voice yet" | playwright | todo |
| T13 | character-bible: Speech voice link | In Luzia's form pick `CHAR-LUZIA-SPEECH` from the suggestions; open her page; follow the link | Code shown as a link that opens the voice; "Used in" on the voice lists Luzia | playwright | todo |
| T14 | book-profile: Remove a language with voice layers | Remove PT-BR from the Profile after T5 | Warning names voice layers; voices keep EN and show no PT-BR layer; History snapshots unchanged | playwright | todo |
| T15 | Desk look | Writing styles and the chapter panel at 1300 px light and dark and at 375 px; compare with `lab.png` and `ch.png` | Desk top bar, voice list, slider track, band, ring and dots; no horizontal scroll at 375 px | playwright | todo |
| T16 | Security: dependencies and rendering | `npm audit --omit=dev --audit-level=high`; `grep -r dangerouslySetInnerHTML src/`; a rule text `<script>alert(1)</script>` | No high advisories, no new dependencies; no matches; the rule shows as text | console | todo |
| T17 | CI | Push `epic/e04-voices` (with the author's OK) | All CI jobs green | manual | todo |

## Observability checks

- [ ] `voice.created {voiceId, type, copied}` and `voice.saved {voiceId, part, version, ms}` during T2–T5
- [ ] `voice.refused` (warn) with `part` and `reason` for the bad offsets in T5, with no text in the line
- [ ] `voice.version.saved {voiceId, number, dimsChanged, sectionsChanged}` and `voice.version.refused {reason: unchanged}` in T6
- [ ] `voice.conflict {voiceId}` (warn) in T7
- [ ] `author.entry.deleted {entryId, linksCleared}` in T8
- [ ] `chapter.style.voice.set`, `chapter.tuning.saved {tuned, outside}` and `chapter.tuning.refused {dim, reason}` in T9, sharing the page request's `requestId`
- [ ] `voice.delete.refused {voiceId, chapters}` in T12; `books.language.removed` with `voiceLayers` in T14
- [ ] Across T1–T14, the log contains none of the names, rules, notes, reasons, change-log lines or paragraphs typed (grep of `logs/app.log`)

## Exit criteria

- [ ] Automated tests green
- [ ] All interactive cases `pass`
- [ ] Observability checks visible
- [ ] No known regressions in previously closed epics (E00–E03 suites and their e2e)
