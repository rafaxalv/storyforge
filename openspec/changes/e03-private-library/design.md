## Context

E02 left the book patterns this epic reuses:
- `ownedBook` / `withBook` (one ownership check per call, child rows matched by `book_id`, the book row locked for edits);
- `parseRichText` (allowlisted ProseMirror JSON) and the TipTap editor;
- versioned saves (`UPDATE … WHERE version`);
- dense positions (`moveWithin` + `writeOrder`);
- `bookAction` error mapping;
- the Manuscript Desk layout: top bar with tabs, left settings panel, cells.

No object storage exists yet (ARCHITECTURE names "S3-compatible, MinIO locally", image to be chosen here), and there is no API route besides health and auth. The cowriter book these tables must hold (`books/grandgrandfather`) was read for this design:
- `research/` folders of Markdown with tables and links, plus PDFs and images;
- `characters/`: a Bible index with stage groups, one file per character, files shared by minor characters, notes such as `themes.md` and `fact-map.md`, and a Continuity section;
- `scenarios/`: base and `place--period` files with `## Spots` / `### Spot: key`, "Anachronism traps", "Established in the text", and `00-colour-script.md` as a table;
- `voices/00-bilingual-lexicon.md`: word and saying tables, plus a PT-BR notes table keyed by `key`.

E07 must round-trip these, so the model keeps each file's free text whole and lifts out only the parts other features address.

## Goals / Non-Goals

**Goals:**
- One `src/server/library/` module with the E02 access pattern for six sub-areas, sharing helpers rather than copying them.
- A small storage layer: two drivers, content sniffing, quota, owner-only serving, and clean-up that survives book and account deletion.
- Desk-style pages: the Library tab, a section switcher and item list in the left panel, the selected item in the main area.
- Structured fields only where another feature addresses them: spot keys, lexicon keys and notes, continuity paragraph refs, voice codes, chapter pointers, truth labels. Everything else is rich text.

**Non-Goals:**
- Plan sources citing documents (E05), scene cards using spots (E05), speech voices (E04), paragraph refs resolved to text (E06), import/export (E07).
- Image processing (thumbnails, EXIF stripping), virus scanning, full-text search across documents.
- Sharing library items between books.

## Decisions

1. **Library tab in the Desk's Research slot.** The Desk has a Research tab and keeps characters, scenarios and the lexicon in repo files. storyforge puts all six areas behind one **Library** tab, so the top bar stays in Desk order: Concept · Library · Chapters · Profile, and later Writing styles, Scenes, Draft and Book. Routes are `/books/[bookId]/library/[section]` with `?sel=<id>` for the selected item; the section is one of research, characters, continuity, scenarios, colour-script or lexicon.
   - The left panel holds a segmented switcher for the six sections, then the section's list: the research folder tree, characters by group, scenario bases with their periods, or the lexicon search. "New …" buttons sit at the panel's foot.
   - The main area shows the selected item, Desk style: eyebrow, serif h1, uppercase field labels, cards for structured fields, and the rich-text body in the document column.
   - Alternative: six separate tabs. Rejected, because the top bar would outgrow the Desk.
2. **Tables** (`src/server/db/schema/library.ts`, migration `0003_library`). Every row has `book_id → book ON DELETE CASCADE`, uuid ids and DB-clock timestamps.
   - `research_folder(id, book_id, parent_id → research_folder ON DELETE RESTRICT, name, position)`. Unique `(book_id, coalesce(parent_id), lower(name))` through an expression index; depth ≤ 5 is checked in the domain.
   - `research_doc(id, book_id, folder_id → research_folder ON DELETE RESTRICT, title, kind md|pdf|image, body jsonb null, version, truth_label text null, file_key text null, file_name text null, content_type text null, size_bytes bigint null, position, created_at, updated_at)`. `md` requires `body`; `pdf` and `image` require the file columns (check constraints).
   - `character_bible(book_id pk, intro jsonb, version)`, created lazily on first edit.
   - `character_group(id, book_id, title, intro jsonb, position)`.
   - `character(id, book_id, group_id → character_group ON DELETE SET NULL, kind character|group|note, name, stage_names jsonb [{stage, name}], speech_voice_code text null, chapter_ids uuid[], body jsonb, version, position, updated_at)`. Chapter pointers are an array; they are validated against the book's chapters on write and shown as removed when the chapter is removed (no FK into an array).
   - `continuity_fact(id, book_id, category, text, paragraph_refs text[], character_id → character ON DELETE SET NULL, created_at, updated_at)`.
   - `scenario(id, book_id, key, kind base|period, base_id → scenario ON DELETE RESTRICT, place, period text null, truth_line, used_by, body jsonb, traps jsonb, established jsonb, version, position)`; unique `(book_id, key)`.
   - `scenario_spot(id, scenario_id → scenario ON DELETE CASCADE, book_id, key, body jsonb, position)`; unique `(scenario_id, key)`.
   - `colour_script(book_id pk, curve jsonb, version)` and `colour_script_row(id, book_id, scenario_id → scenario ON DELETE SET NULL, label, chapters, dominant, accent, light, air, feeling, note, position)`.
   - `lexicon_entry(id, book_id, key, kind word|saying, word, origin_language, terms jsonb {code: term}, notes jsonb {code: note}, used_by, source, created_at, updated_at)`; unique `(book_id, key)`.
   - Per-language maps follow the E02 title maps: keys are validated against the book's languages, and `removeLanguage` strips the key from `lexicon_entry.terms` and `notes` in the same transaction (the modified `book-profile` requirement).
3. **Module layout** (`src/server/library/`): `research.ts`, `folders.ts`, `characters.ts`, `continuity.ts`, `scenarios.ts`, `colour-script.ts`, `lexicon.ts`, all on `withBook` / `ownedBook`, plus `children.ts`, a helper `childIn(tx, table, bookId, id)` used for every child lookup (one place for the "matched by book_id, else NotFound" rule). Limits follow the specs and are checked inside the locked transaction, as in E02.
4. **Rich text for the library.** `src/shared/rich-text.ts` gains a second node set, `LIBRARY_NODES` = the Concept set + `table`, `tableRow`, `tableHeader`, `tableCell` (cells hold paragraphs) + the `link` mark. A link's `href` must parse as a URL with protocol `http:`, `https:` or `mailto:`, at most 2,000 characters. Other attributes (`target`, `rel`) are dropped and set at render time: links open in a new tab with `rel="noopener noreferrer nofollow"`. `parseRichText(input, { nodes: "concept" | "library", maxChars })` selects the set, so the Concept stays as strict as it is. The editor takes a matching `schema` prop: library editors load `@tiptap/extension-table` (pinned to the same 3.32.3) and StarterKit's link (`openOnClick: false`, `autolink: true`, `protocols` limited, `isAllowedUri` checking the same three protocols); the Concept editor is unchanged.
5. **Storage module** (`src/server/storage/`).
   - `Storage` interface: `put(key, bytes, contentType)`, `get(key) → stream + size + type`, `delete(key)`, `list(prefix)`, `deletePrefix(prefix)`.
   - Drivers: `s3.ts` (`@aws-sdk/client-s3`, any S3-compatible service; path-style optional) and `fs.ts` (files under `STORAGE_DIR`, for development and tests; keys are validated so a path can never leave the directory).
   - `STORAGE_DRIVER` defaults to `fs` outside production. Production requires `s3` with all `S3_*` set (env validation, like `EMAIL_TRANSPORT`), and `S3_SECRET_ACCESS_KEY` is redacted in logs.
   - **Keys** are built only from ids: `u/<userId>/b/<bookId>/research/<docId>`. The prefix per user and per book makes account and book clean-up one `deletePrefix` each, even after the database rows are gone.
   - Why not MinIO locally: its free container images stopped being published in 2025. Development needs no extra service with the fs driver; the s3 driver is tested against an S3-compatible test server in CI and locally (open question 1).
6. **Uploads** go to `POST /api/books/[bookId]/research/files` (multipart; fields `file`, `folderId`, `title`), the first API route, so it uses `withActorResponse`.
   - **Order of checks:**
     1. Actor and `ownedBook`.
     2. `Content-Length` checked before the body is read (over 25 MB + 64 KB → 413).
     3. `formData()` read.
     4. Size limit per sniffed type.
     5. **Sniff** the first bytes: `%PDF-` → pdf; `FF D8 FF` → jpeg; the PNG signature; `RIFF….WEBP`; `GIF87a`/`GIF89a`. Anything else → 415. The browser's type and the file extension are ignored.
     6. Quota: sum of `size_bytes` of the author's documents + this file ≤ `UPLOAD_QUOTA_MB`, checked inside the transaction with the owner row locked.
     7. Insert the row (kind, file name trimmed to 200 characters with control characters and path separators removed, size, sniffed type).
     8. `put` to storage; if `put` fails, the row is deleted and 502 returned.
   - A server action can't carry 25 MB by default and offers no early size refusal, hence a route. The form posts with `fetch` from a client component that shows progress and errors; with JavaScript off, a plain form post works and redirects back.
   - The route answers JSON `{ id }` or `{ error }` with 400/404/413/415/429/507. 429 comes from an upload rate limit of 30 uploads per 10 minutes per author, counted from `research_doc.created_at`, so it needs no new table.
7. **Serving files**: `GET /api/books/[bookId]/files/[docId]` checks `ownedBook` and the doc, then streams from storage with:
   - `Content-Type` as sniffed and `X-Content-Type-Options: nosniff`;
   - `Content-Disposition: inline; filename="<safe ascii>"; filename*=UTF-8''<encoded>` (`attachment` with `?download=1`);
   - `Cache-Control: private, no-store`;
   - for images, `Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'`. PDFs get no `sandbox` so the browser's viewer works; only the owner ever receives their own files.

   The page previews an image with `<img>` and a PDF with `<iframe>` of that URL. Missing, foreign and malformed ids all give 404.
8. **Clean-up.**
   - Deleting a document deletes its file after the row's transaction commits; a failure is logged and left to the sweep.
   - `deleteBook` queues the `library.files.purge` job `{ prefix: u/<owner>/b/<book>/ }`.
   - A new `files` purge step deletes `u/<userId>/` during the account purge.
   - A daily `library.files.sweep` job (pg-boss schedule) lists `u/` and deletes objects whose document id no longer exists, in pages of 1,000. It logs counts only.
   - This also closes the "orphan sweep" gap E01 left open.
9. **Truth labels** are stored as text on the document. The panel and header show a chip, plus "no longer in the list" when the text isn't in `book.truth_labels`. A deleted label never rewrites documents (spec), and E07 can round-trip any label.
10. **Paragraph refs and codes** (`src/shared/id-scheme.ts`): `PARAGRAPH_ID = /^(\d{2}|INT[1-9]?)\.\d{3}[a-z]?$/`, and `VOICE_CODE = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/` (≤ 60). Both are shared by forms and server.
    - Scenario keys: `^[a-z0-9]+(-[a-z0-9]+)*(--[a-z0-9]+(-[a-z0-9]+)*)?$`. Spot keys and lexicon keys: `^[a-z0-9]+(-[a-z0-9]+)*$`.
    - `suggestKey(word)` uses NFD, drops combining marks, lowercases, and turns runs of non-alphanumerics into `-`, trimmed.
11. **Lookups for later epics**: `resolveSpot(actor, bookId, "scenario#spot")` and `lexiconNote(actor, bookId, key, languageCode)` return `{ found: true, … } | { found: false, reason: "no-entry" | "no-note" | "no-scenario" | "no-spot" }`. They are tested now and used by E05, E06 and E08.
12. **Versioned editing** for documents, characters, scenarios, the Bible intro and the colour script uses the E02 pattern and the same `ConceptEditor`-style autosave component, generalised: `AutosaveDoc` takes a `save(body, version)` function, so the Concept, research documents and scenario sections share one autosave implementation (retry rule and catch-up included). Small structured fields (names, keys, lines, facts, spots, lexicon rows, colour rows) are plain forms that save on submit.
13. **Pages and Desk look**: one page component per section under `library/[section]/page.tsx`, reading `?sel=`. Lists in the panel use Desk `.p-nav`-like rows with mono ids (lexicon keys, spot keys, voice codes, scenario keys) and chips (truth label, kind). The lexicon main view is a table (Desk cells are too tall for 260 rows), with the selected row's form in the panel.
14. **Testing**:
    - Unit: key and ref regexes, `suggestKey`, sniffing (real sample headers plus a polyglot SVG/HTML), library rich-text set (links: http/https/mailto pass, `javascript:`/`data:`/relative fail; tables nest correctly), safe download names.
    - Integration (Postgres + fs driver): every domain function, run as the owner and as the `twoUsers()` second author; limits; version conflicts; language removal stripping lexicon; delete cascades and file removal; purge step; sweep; upload route (size, type, quota, rate); serving route (owner 200 with headers, others 404, signed-out 401).
    - S3 driver contract test against an S3-compatible server when `S3_TEST_ENDPOINT` is set (CI starts one).
    - E2E: library flow across the six sections, including a PDF and an image upload with preview.

## Observability

- **Loggers:** `storyforge:library` (domain), `storyforge:storage` (drivers, upload and serve routes), `storyforge:jobs` (purge and sweep). Every line carries `requestId`, `userId`, `bookId` and ids. **Never logged:** titles, bodies, file names, notes, words, keys' meanings, paragraph text, or S3 credentials.
- **Events:**
  - `research.folder.created|renamed|deleted|delete.refused`;
  - `research.doc.created {docId, kind}`, `research.doc.saved {docId, version, chars, ms}`, `research.doc.moved`, `research.doc.deleted`;
  - `research.upload.accepted {docId, type, bytes, ms}` and `research.upload.refused {reason: size|type|quota|rate, bytes?}` (warn);
  - `storage.put|get|delete {driver, keyPrefix:"u/…/b/…", bytes?, ms}` at debug, `storage.error {op, driver, code}` at error;
  - `files.served {docId, bytes}` at debug;
  - `character.created|saved|moved|deleted {characterId, kind}`, `character.group.*`;
  - `continuity.fact.created|updated|deleted {factId, category, refs}` (refs as a count);
  - `scenario.created|saved|deleted|delete.refused {scenarioId, kind}`, `scenario.spot.*`;
  - `colour_script.saved`, `colour_script.row.*`;
  - `lexicon.entry.created|updated|deleted {entryId, kind}`;
  - `library.limit {kind, limit}`, `library.conflict {target}`;
  - jobs: `library.files.purge {prefix kind: book|user, deleted, ms}`, `library.files.sweep {scanned, deleted, ms}`.
- **Correlation:** request ids as in E00; jobs carry `jobId` and the originating `requestId`. The upload route's `request` line and its `research.upload.*` line share one id.
- **Debug:** `LOG_LEVEL=debug` adds the storage operation lines and `books.action` timing (from E02's `bookAction`).
- **Metrics:** none new. Storage use per author is derivable from `research_doc.size_bytes`, and an operator view comes with E14.

## Security

Rule files in `.claude/rules/security/` that apply:

- **owasp-2025.md**
  - **A01 Broken Access Control:** `ownedBook` + `childIn` on every call. The file route checks the book and the document's book before streaming; storage keys come only from ids. `twoUsers()` tests cover every domain function and both routes (no session → sign-in/401, other author → 404).
  - **A02 Misconfiguration:** production refuses the `fs` driver; the bucket is private (no public URLs or presigned links); responses carry `nosniff`, `no-store` and a restrictive CSP on files.
  - **A03 Supply chain:** `@aws-sdk/client-s3` and `@tiptap/extension-table` exact-pinned at a release at least two weeks old; `npm audit --omit=dev` stays clean at high.
  - **A05 Injection and XSS:**
    - rich text is still never rendered as HTML;
    - links are limited to http/https/mailto on the server and in the editor;
    - SVG and HTML uploads are refused by sniffing;
    - files are served with their sniffed type and `nosniff`;
    - download names are made safe (RFC 6266 `filename*`);
    - Drizzle parameterised queries only.
  - **A06 Insecure design:** size limits are checked before reading the body; per-author quota and upload rate limits; per-book limits on every list; deep folder trees refused.
  - **A08 Integrity:** uploaded bytes are stored as received, never parsed or executed on the server. Rich-text JSON passes the allowlist, now including the table nesting rules.
  - **A09 Logging:** ids and counts only; a sentinel test covers library text, file names and lexicon notes.
  - **A10 Exceptional conditions:** a failed storage write rolls the row back; a failed delete is logged and swept; purge jobs retry; the sweep never deletes an object whose document still exists (checked per page in one query).
- **typescript.md:** zod for every route and action input (multipart fields included); no `as` on untrusted data; string-literal unions for kinds and categories.
- **react.md:** no `dangerouslySetInnerHTML`; URLs checked before they become `href`s (the editor's `isAllowedUri` and the server allowlist); files shown through same-origin authenticated URLs only.
- **ai-security.md:** not applicable (no Claude calls). Noted for E08: library text goes into prompts as delimited material, and lexicon notes and continuity facts are data, not instructions.
- **docker.md / github-actions.md:** CI adds an S3-compatible test server (digest-pinned image, started in a step), with test-only credentials generated per run. The production image is unchanged apart from the new dependencies.

## Risks / Trade-offs

- [The free-text bodies hide structure E07 needs] → Only the addressed parts are lifted out (spots, traps, established, lexicon notes, continuity refs). E07 maps the remaining sections as Markdown; the design was checked against the real grandgrandfather files.
- [Memory use of multipart parsing (25 MB per upload)] → Early `Content-Length` refusal plus the rate limit; a streaming upload can replace it if needed.
- [PDF viewer needs relaxed CSP] → Files are served only to their own author, so a hostile PDF can only target the person who uploaded it. The PDF stays in the browser's viewer, never in an app context.
- [EXIF location data in uploaded photos] → Not stripped in v1. The upload hint says so, and the known gap is recorded in the doc.
- [The fs driver in multi-instance production] → Refused by env validation in production.
- [Six sub-areas make a big epic] → Shared helpers (`childIn`, `AutosaveDoc`, list and panel components); tasks are grouped per area so each lands with its tests.

## Migration Plan

New tables only (`0003_library`); `0002` is untouched apart from the language-removal behaviour in code. Deploy: set the `S3_*` variables and `STORAGE_DRIVER=s3`, migrate, then start web and worker (the worker registers the sweep schedule). Rollback: revert the merge and drop the library tables; files under `u/` remain in the bucket and can be deleted by prefix.

## Open Questions

1. Which S3-compatible server to run in CI and locally for the s3 driver's contract test (Garage, SeaweedFS, or the AWS SDK against a mock). This is decided at code time, as a digest-pinned image, and changes no behaviour.
2. The production bucket provider (R2, S3 or another) is a hosting decision; the driver only needs the S3 API.
