## Automated tests

Prerequisites: Postgres up (`docker-compose up -d`), `npm run db:migrate`. The fs storage driver needs nothing else. The S3 contract test runs when `S3_TEST_ENDPOINT` is set (CI starts an S3-compatible server). E2E needs `npm run build` and Playwright's Chromium.

- Command: `npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`
- **Unit tests:**
  - `tests/unit/id-scheme.test.ts` (extended) → character-bible / "Bad paragraph reference", "Invalid voice code"; scenarios / "Invalid or duplicate key" (format half); bilingual-lexicon / "Suggested key", "Invalid or duplicate key" (format half)
  - `tests/unit/rich-text.test.ts` (extended) → research-library / "Unsafe link" (javascript:, data:, relative refused; http, https, mailto kept), table nesting; the Concept set still refuses tables and links
  - `tests/unit/storage.test.ts` → research-library / "Wrong type" (sniffing PDF, JPEG, PNG, WebP, GIF; SVG, HTML, a renamed executable and an SVG/HTML polyglot refused), fs key containment, safe download names
  - `tests/unit/env-storage.test.ts` → production refuses `fs`, requires every `S3_*`; the secret is redacted
- **Integration tests:**
  - `tests/integration/research.test.ts` → research-library / "Nested folders", "Delete a folder that is not empty", "Duplicate name", "Write and reload", "Unsafe link", "Stale save", "Label a document", "Label removed from the book", "No plans yet"; folder and document limits
  - `tests/integration/uploads.test.ts` → research-library / "Upload a PDF", "Wrong type", "Too large or over quota", "Owner opens a file", "Others cannot"; upload rate limit; storage failure rolls the row back; response headers (type, nosniff, no-store, CSP, Content-Disposition, `?download=1`)
  - `tests/integration/files-cleanup.test.ts` → research-library / "Delete an uploaded document", "Delete the book", "Account deletion", "Orphan sweep"; the sweep keeps live files
  - `tests/integration/characters.test.ts` → character-bible / "Groups by stage", "Delete a group with entries", "Add a character", "Names by stage", "Pointer to a removed chapter", "Invalid voice code"; versioned body; limit
  - `tests/integration/characters.test.ts` ("character-bible: Continuity record") → character-bible / "Add a fact", "Bad paragraph reference", "Filter"; facts on a character's page; limit
  - `tests/integration/scenarios.test.ts` → scenarios / "Base and period", "Invalid or duplicate key", "Delete a base with periods", "Traps and established details", "Add spots", "Resolve a reference"; limits
  - `tests/integration/scenarios.test.ts` ("scenarios: Colour script") → scenarios / "Rows in story order", "Scenario deleted"
  - `tests/integration/lexicon.test.ts` → bilingual-lexicon / "Add an entry", "Suggested key", "Invalid or duplicate key", "Search", "Note in a language", "Unknown key"; book-profile / "Remove a language with lexicon notes"
  - `tests/integration/library-access.test.ts` → research-library / "Another author's library": every library function called as the second author of `twoUsers()`, plus child ids from another book, the upload route and the file route signed out and as the other author
  - `tests/integration/log-hygiene.test.ts` (extended) → sentinel text in titles, bodies, file names, character names, facts, spot text and lexicon words and notes never appears in logs
  - `tests/integration/s3-contract.test.ts` → the s3 driver put / get / delete / list / deletePrefix against a real S3-compatible server (skipped when `S3_TEST_ENDPOINT` is unset)
- **E2E tests:**
  - `tests/e2e/library.spec.ts` → research-library / "Open a section and an item" and the full author flow across the six sections, with a PDF and a JPEG uploaded and previewed and an SVG refused
- Existing E00–E02 suites stay green (the Concept now uses `AutosaveDoc`).

## Interactive cases

| ID | Scenario | Steps | Expected | Tool | Result |
|----|----------|-------|----------|------|--------|
| T1 | research-library: Library tab | Open a book, click Library, switch through the six sections, select an item, reload | Tab in Desk order (Concept · Library · Chapters · Profile); panel switcher and lists; selection kept after reload | playwright | pass (in-app browser 2026-11-26; `library.spec.ts` asserts the tab and `aria-current`) |
| T2 | research-library: Folders and a written document | Create places › corumba; a document with a heading, a 3-row table and an https link; reload; try a folder delete while it holds the doc | Tree as made; content kept; delete refused with message | playwright | pass (sources › corumba; delete of `sources/` refused: "Move or delete what is in this folder first."; table and link kept after reload, also in `library.spec.ts`) |
| T3 | research-library: Uploads | Upload the cowriter `borba-garajo-8.pdf` and a JPEG from `research/images`; then an SVG and a 30 MB PDF | PDF shown in an iframe, image shown; download works; SVG and 30 MB refused with messages; nothing stored for them | playwright | pass (with a generated 290 KB one-page PDF and a 480×320 JPEG instead of the cowriter files; SVG → 415 message, 30 MB → "too large", nothing stored) |
| T4 | research-library: File privacy | Copy the PDF's file URL; open it signed out and as a second author; `curl -I` as the owner | Sign-in page / 404; owner gets `application/pdf`, `nosniff`, `no-store` | playwright + http | pass (owner: `application/pdf`, `nosniff`, `private, no-store`; a fetch signed out gets 401 and a browser tab goes to sign-in (middleware unit test); second author 404 in `library.spec.ts`) |
| T5 | research-library: Truth labels | Label a doc DOCUMENTED; remove a label used by another doc from the Profile | Chip shown; the other doc shows its label as no longer in the list | playwright | pass (FAMILY TRADITION removed in Profile; the doc shows the chip "no longer in the list") |
| T6 | character-bible: Bible | Edit the intro; add groups "Benedito and his family", "Before the war"; add Luzia (voice `CHAR-LUZIA-SPEECH`, chapters 01, 02, INT, stage names); a group entry; a note "Themes"; delete a group | As specified; entries of a deleted group under "No group"; `luzia speech` refused | playwright | pass (chapters 01, 02, INT; 02 later removed shows "02 (removed)"; group entry and note added; deleting the group moved Luzia to no group; `luzia speech` refused) |
| T7 | character-bible: Continuity | Add facts in three categories with refs `01.003`, `INT.002`, `03.014a`; try `3.14`; filter by Money and by Luzia | Listed by category with mono refs; bad ref refused; filters work; Luzia's page lists hers | playwright | pass |
| T8 | scenarios: Scenarios and spots | Create `cachoeira` and `cachoeira--1868-1877`; add spots `quay`, `market`; write traps and established; try key `Cachoeira 1868`; delete the base | Period under base; refs `cachoeira#quay`; sections kept; bad key refused; base delete refused | playwright | pass (spots on the period show `cachoeira--1868-1877#quay`; base delete: "Delete or move this place's periods first.") |
| T9 | scenarios: Colour script | Write the curve; add two rows linked to scenarios; reorder; delete one scenario | Table in the new order; row of the deleted scenario keeps its text, marked | playwright | pass (after adding the "no scenario" chip during this run) |
| T10 | bilingual-lexicon: Lexicon | Add "senzala" (EN note), "Sinhô / Sinhá" (suggested key), a saying; add a PT-BR note; search "cach"; remove PT-BR from the profile | Keys as specified; table with EN and PT-BR columns; search filters; PT-BR notes gone after removal | playwright | pass (`sinho-sinha` suggested; search checked with "capit"; removal warning now names lexicon terms and notes) |
| T11 | Desk look | Library sections at 1300 px light and dark and at 375 px; compare with the Desk's `lab.png` | Desk top bar, panel, mono ids, chips, field labels; panel after content on narrow screens; no horizontal scroll | playwright | pass (section switcher moves above the page on narrow screens; colour script overflow fixed during the run; every section 375 px wide) |
| T12 | research-library: Clean-up | Upload a file, delete the book, run the worker; then upload again and delete the account; plant an orphan file and run the sweep | Storage prefix empty after the purge; account purge removes the user prefix; sweep removes only the orphan | console | pass (worker: `library.files.purge` deleted 2; sweep queued by hand scanned 1, deleted the orphan; account purge ran steps books and files after its 60 s delay; `.storage` empty) |
| T13 | Security: dependencies | `npm audit --omit=dev --audit-level=high`; pins in package.json; `grep -r dangerouslySetInnerHTML src/` | No high advisories; exact versions; no matches | console | pass (4 moderate, none high; `@aws-sdk/client-s3` 3.1166.0, `@tiptap/extension-table` 3.32.3) |
| T14 | CI | Push `epic/e03-private-library` (with the author's OK) | All CI jobs green, the S3 contract test included | manual | pass (run 46017601722: check and image green; 362 unit + integration tests, `s3-contract.test.ts` ran) |

## Observability checks

- [x] `research.upload.accepted` with `docId`, `type`, `bytes`, `ms` sharing the upload `request` line's `requestId` (T3)
- [x] `research.upload.refused` (warn) with `reason` `type` and `size` and no file name (T3)
- [x] `access.denied` for the second author on the file route, no file data in the line (T4; asserted in `library-access.test.ts`, and `reason: unauthenticated` seen for the signed-out fetch)
- [x] `character.created`, `continuity.fact.created` with `category` and `refs` as a count (T6, T7)
- [x] `scenario.delete.refused`, `scenario.spot.created` (T8); `lexicon.entry.created` (T10)
- [x] `library.files.purge` and `library.files.sweep` with counts and `jobId` (T12)
- [x] With `LOG_LEVEL=debug`, `storage.put|get|delete` lines appear during T3, with the driver and the key masked as `u/…/b/…/research/…` (no byte counts; sizes are on `research.upload.accepted`)
- [x] Across T1–T12, the log contains none of the titles, texts, file names, names or notes typed (grep of `logs/app.log` on 2026-11-26 and 2026-11-27)

## Exit criteria

- [x] Automated tests green locally (216 unit, 146 integration with `S3_TEST_ENDPOINT`, 22 e2e)
- [x] All interactive cases `pass`
- [x] Observability checks visible
- [x] No known regressions in previously closed epics (E00–E02 suites and their e2e)
