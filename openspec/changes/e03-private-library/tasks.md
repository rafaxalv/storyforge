## 1. Foundations

- [ ] 1.1 Add `@aws-sdk/client-s3` and `@tiptap/extension-table` (exact pins, releases at least two weeks old, table at TipTap's pinned 3.32.3); verify install, `npm audit --omit=dev --audit-level=high` clean, build passes
- [ ] 1.2 `src/shared/id-scheme.ts`: paragraph-id, voice-code, scenario-key and spot/lexicon-key patterns, `suggestKey()`; verify unit tests
- [ ] 1.3 `src/shared/rich-text.ts`: library node set (tables with StarterKit-style nesting, link mark with http/https/mailto only), `parseRichText(input, { nodes })`; Concept behaviour unchanged; verify unit tests incl. unsafe links and bad table nesting
- [ ] 1.4 Editor: `schema` prop on `rich-text-editor.tsx` loading tables and links for library editors (`isAllowedUri`, no open-on-click, rel noopener); table and link toolbar buttons; verify in the browser that pasted HTML with `javascript:` links and scripts arrives as plain text
- [ ] 1.5 Generalise the Concept autosave into `AutosaveDoc` (save function prop, same retry and catch-up rules) and switch the Concept to it; verify the E02 Concept e2e and integration tests stay green

## 2. Storage

- [ ] 2.1 Env: `STORAGE_DRIVER`, `STORAGE_DIR`, `S3_*`, `UPLOAD_QUOTA_MB` with production rules (s3 required, all S3 vars set) and secret redaction; `.env.example` and CI env; verify env unit tests
- [ ] 2.2 `src/server/storage/`: `Storage` interface, fs driver (path containment), s3 driver, key builder from ids, `sniff()`, safe download names; verify unit tests (sniff samples incl. SVG/HTML polyglots, key containment, names)
- [ ] 2.3 S3 driver contract test against an S3-compatible test server (choose and digest-pin the image; `docker run` step in CI with generated test credentials; skipped locally when `S3_TEST_ENDPOINT` is unset, documented); verify green in CI

## 3. Database

- [ ] 3.1 `src/server/db/schema/library.ts` (all tables, cascades, check constraints, unique and expression indexes) exported from the schema index; verify `npm run db:generate` produces `0003_library` and migrate applies to dev and test databases

## 4. Domain module

- [ ] 4.1 `src/server/library/children.ts` (`childIn`) and shared limits; verify unit and integration tests (foreign child ids → not found)
- [ ] 4.2 Research folders (create, rename, nest ≤ 5, move, delete only when empty, unique names) and documents (create md, save versioned, rename, label, move, delete with file removal, cited-by placeholder); verify integration tests
- [ ] 4.3 Uploads: domain function for quota, rate limit and row creation; the upload route (`withActorResponse`, early Content-Length refusal, multipart zod, sniff, put, rollback on storage failure); the file route (owner-only, headers, download mode); verify integration tests for each status code and header
- [ ] 4.4 Clean-up: delete-time removal, `library.files.purge` job on book deletion, `files` purge step, daily `library.files.sweep` schedule in the worker; verify integration tests (book delete, account delete, orphan sweep never removes live files)
- [ ] 4.5 Characters: Bible intro (lazy row, versioned), groups (CRUD, reorder, delete moves entries to No group), entries (kinds, names by stage, voice code, chapter pointers validated against the book, body versioned, reorder, move between groups); verify integration tests
- [ ] 4.6 Continuity facts (categories, paragraph refs validated, optional character, filters, list on the character); verify integration tests
- [ ] 4.7 Scenarios (base/period, keys, delete rules, content sections versioned) and spots (keys unique per scenario, reorder, `resolveSpot`); verify integration tests
- [ ] 4.8 Colour script (curve versioned, rows CRUD and reorder, scenario deleted → row kept); verify integration tests
- [ ] 4.9 Lexicon (keys, kinds, per-language terms/notes validated against book languages, search, `lexiconNote`); `removeLanguage` strips lexicon terms and notes in the same transaction; verify integration tests incl. the modified book-profile scenario

## 5. Pages and UI

- [ ] 5.1 Library tab in the top bar (Concept · Library · Chapters · Profile); `library/[section]` routes with `?sel=`; panel section switcher and per-section lists; empty states; verify in the browser
- [ ] 5.2 Research: folder tree with new/rename/delete, document page (header fields, truth-label chip incl. "no longer in the list", autosaved body, cited-by), upload control (progress, errors, no-JS fallback), PDF and image preview with download; verify in the browser incl. a 290 KB PDF and a JPEG
- [ ] 5.3 Characters: groups and entries in the panel, Bible intro, entry page (kind, names by stage, voice code, chapter pointers with removed state, body, its continuity facts); verify in the browser
- [ ] 5.4 Continuity: list by category with filters (category, character), fact form with refs in mono; verify in the browser
- [ ] 5.5 Scenarios: bases with periods in the panel, scenario page (fields, body, traps, established), spots with `scenario#spot` references; colour script page (curve + table rows with reorder); verify in the browser
- [ ] 5.6 Lexicon: table view (words and sayings, a note column per language, search), entry form in the panel with key suggestion; verify in the browser
- [ ] 5.7 Desk look check against the Desk screenshots, light and dark, 1300 px and 375 px; verify screenshots

## 6. Observability

- [ ] 6.1 `storyforge:library` and `storyforge:storage` events and job lines from design.md with ids, kinds and counts only; debug storage lines; verify in a manual run that an upload's `request` line and `research.upload.accepted` share a `requestId`
- [ ] 6.2 Review every new log call for text, file names, words, notes and credentials; verify with the extended sentinel log test

## 7. Tests

- [ ] 7.1 Unit: `id-scheme` additions, `rich-text` library set, `storage` (sniff, keys, names, fs containment), env storage rules; verify green
- [ ] 7.2 Integration: `research.test.ts`, `uploads.test.ts`, `files-cleanup.test.ts`, `characters.test.ts`, `continuity.test.ts`, `scenarios.test.ts`, `colour-script.test.ts`, `lexicon.test.ts`, `library-access.test.ts` (twoUsers across every function and both routes), and the library flow in `log-hygiene.test.ts`; verify green
- [ ] 7.3 E2E: `tests/e2e/library.spec.ts` (every section; upload a PDF and an image with preview; refusal of an SVG; lexicon search; spot reference shown); verify green
- [ ] 7.4 Security checks from design.md, each covered:
  - A01: other author and signed-out on every function and both routes (`library-access.test.ts`);
  - A02: production env refuses fs (env unit test) and file responses carry nosniff, no-store and CSP (`uploads.test.ts`);
  - A03: audit clean and exact pins (test-plan row);
  - A05: unsafe links refused, SVG/HTML refused, safe download names (`rich-text`, `storage`, `uploads` tests);
  - A06: size, quota, rate and list limits;
  - A08: table nesting allowlist;
  - A09: sentinel test;
  - A10: storage failure rollback and sweep safety;

  verify each listed test passes
- [ ] 7.5 Run the full suite (`npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e`) and execute test-plan.md; every row `pass`

## 8. Docs

- [ ] 8.1 Write `doc/private-library.md` (findability header: files, entrypoints, loggers, events, env, specs; how it works; known gaps such as EXIF and cited-by until E05), add it to `doc/README.md`, add the library and storage conventions to `openspec/config.yaml` context, update ARCHITECTURE.md (storage drivers, no MinIO), and close the orphan-sweep gap in `doc/auth.md`; verify `grep -l "src/server/library" doc/*.md` finds the doc
