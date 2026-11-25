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
  - `tests/integration/continuity.test.ts` → character-bible / "Add a fact", "Bad paragraph reference", "Filter"; facts on a character's page; limit
  - `tests/integration/scenarios.test.ts` → scenarios / "Base and period", "Invalid or duplicate key", "Delete a base with periods", "Traps and established details", "Add spots", "Resolve a reference"; limits
  - `tests/integration/colour-script.test.ts` → scenarios / "Rows in story order", "Scenario deleted"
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
| T1 | research-library: Library tab | Open a book, click Library, switch through the six sections, select an item, reload | Tab in Desk order (Concept · Library · Chapters · Profile); panel switcher and lists; selection kept after reload | playwright | todo |
| T2 | research-library: Folders and a written document | Create places › corumba; a document with a heading, a 3-row table and an https link; reload; try a folder delete while it holds the doc | Tree as made; content kept; delete refused with message | playwright | todo |
| T3 | research-library: Uploads | Upload the cowriter `borba-garajo-8.pdf` and a JPEG from `research/images`; then an SVG and a 30 MB PDF | PDF shown in an iframe, image shown; download works; SVG and 30 MB refused with messages; nothing stored for them | playwright | todo |
| T4 | research-library: File privacy | Copy the PDF's file URL; open it signed out and as a second author; `curl -I` as the owner | Sign-in page / 404; owner gets `application/pdf`, `nosniff`, `no-store` | playwright + http | todo |
| T5 | research-library: Truth labels | Label a doc DOCUMENTED; remove a label used by another doc from the Profile | Chip shown; the other doc shows its label as no longer in the list | playwright | todo |
| T6 | character-bible: Bible | Edit the intro; add groups "Benedito and his family", "Before the war"; add Luzia (voice `CHAR-LUZIA-SPEECH`, chapters 01, 02, INT, stage names); a group entry; a note "Themes"; delete a group | As specified; entries of a deleted group under "No group"; `luzia speech` refused | playwright | todo |
| T7 | character-bible: Continuity | Add facts in three categories with refs `01.003`, `INT.002`, `03.014a`; try `3.14`; filter by Money and by Luzia | Listed by category with mono refs; bad ref refused; filters work; Luzia's page lists hers | playwright | todo |
| T8 | scenarios: Scenarios and spots | Create `cachoeira` and `cachoeira--1868-1877`; add spots `quay`, `market`; write traps and established; try key `Cachoeira 1868`; delete the base | Period under base; refs `cachoeira#quay`; sections kept; bad key refused; base delete refused | playwright | todo |
| T9 | scenarios: Colour script | Write the curve; add two rows linked to scenarios; reorder; delete one scenario | Table in the new order; row of the deleted scenario keeps its text, marked | playwright | todo |
| T10 | bilingual-lexicon: Lexicon | Add "senzala" (EN note), "Sinhô / Sinhá" (suggested key), a saying; add a PT-BR note; search "cach"; remove PT-BR from the profile | Keys as specified; table with EN and PT-BR columns; search filters; PT-BR notes gone after removal | playwright | todo |
| T11 | Desk look | Library sections at 1300 px light and dark and at 375 px; compare with the Desk's `lab.png` | Desk top bar, panel, mono ids, chips, field labels; panel after content on narrow screens; no horizontal scroll | playwright | todo |
| T12 | research-library: Clean-up | Upload a file, delete the book, run the worker; then upload again and delete the account; plant an orphan file and run the sweep | Storage prefix empty after the purge; account purge removes the user prefix; sweep removes only the orphan | console | todo |
| T13 | Security: dependencies | `npm audit --omit=dev --audit-level=high`; pins in package.json; `grep -r dangerouslySetInnerHTML src/` | No high advisories; exact versions; no matches | console | todo |
| T14 | CI | Push `epic/e03-private-library` (with the author's OK) | All CI jobs green, the S3 contract test included | manual | todo |

## Observability checks

- [ ] `research.upload.accepted` with `docId`, `type`, `bytes`, `ms` sharing the upload `request` line's `requestId` (T3)
- [ ] `research.upload.refused` (warn) with `reason` `type` and `size` and no file name (T3)
- [ ] `access.denied` for the second author on the file route, no file data in the line (T4)
- [ ] `character.created`, `continuity.fact.created` with `category` and `refs` as a count (T6, T7)
- [ ] `scenario.delete.refused`, `scenario.spot.created` (T8); `lexicon.entry.created` (T10)
- [ ] `library.files.purge` and `library.files.sweep` with counts and `jobId` (T12)
- [ ] With `LOG_LEVEL=debug`, `storage.put|get|delete` lines with driver and byte counts appear during T3
- [ ] Across T1–T12, the log contains none of the titles, texts, file names, names or notes typed (grep)

## Exit criteria

- [ ] Automated tests green
- [ ] All interactive cases `pass`
- [ ] Observability checks visible
- [ ] No known regressions in previously closed epics (E00–E02 suites and their e2e)
