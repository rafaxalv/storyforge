---
feature: private-library
epic: E03
change: e03-private-library
status: final
updated: 2026-11-27
# --- findability: keep these lists exact; agents grep them ---
files: [src/server/library/research.ts, src/server/library/uploads.ts, src/server/library/files.ts, src/server/library/characters.ts, src/server/library/continuity.ts, src/server/library/scenarios.ts, src/server/library/lexicon.ts, src/server/library/log.ts, src/server/storage/types.ts, src/server/storage/keys.ts, src/server/storage/sniff.ts, src/server/storage/fs-driver.ts, src/server/storage/s3-driver.ts, src/server/storage/index.ts, src/server/db/schema/library.ts, src/server/db/migrations/0003_library.sql, src/server/books/core.ts, src/server/books/languages.ts, src/server/books/purge.ts, src/server/jobs/names.ts, src/server/env.ts, src/server/log.ts, src/worker.ts, src/middleware.ts, src/shared/library.ts, src/shared/id-scheme.ts, src/shared/rich-text.ts, src/client/autosave-doc.tsx, src/client/rich-text-editor.tsx, src/app/api/books/[bookId]/research/files/route.ts, src/app/api/books/[bookId]/files/[docId]/route.ts, src/app/(app)/books/[bookId]/library/page.tsx, src/app/(app)/books/[bookId]/library/[section]/page.tsx, src/app/(app)/books/_library/shell.tsx, src/app/(app)/books/_library/research.tsx, src/app/(app)/books/_library/characters.tsx, src/app/(app)/books/_library/continuity.tsx, src/app/(app)/books/_library/scenarios.tsx, src/app/(app)/books/_library/lexicon.tsx, src/app/(app)/books/library-actions.ts, src/app/(app)/books/library-forms.tsx, src/app/(app)/books/actions.ts, src/app/(app)/books/book-nav.tsx, src/app/globals.css, docker-compose.yml, .github/workflows/ci.yml, playwright.config.ts, vitest.config.ts, tests/s3-test.ts, tests/e2e/s3-bucket.ts, tests/e2e/library.spec.ts, tests/fixtures/files/]
entrypoints: ["/books/[bookId]/library", "/books/[bookId]/library/[section]", "?sel=<id> | ?sel=folder:<id> | ?sel=group:<id>", "?part=traps|established (scenarios)", "?category=&character= (continuity)", "?q= (lexicon)", "POST /api/books/[bookId]/research/files", "GET /api/books/[bookId]/files/[docId]", "GET /api/books/[bookId]/files/[docId]?download=1", "server action: itemAction (folder/doc/group/entry/fact/scenario/spot/colourRow/lexicon ops)", "server action: saveFolderAction", "server action: createDocAction", "server action: updateDocMetaAction", "server action: saveDocBodyAction", "server action: saveGroupAction", "server action: saveEntryAction", "server action: saveEntryBodyAction", "server action: saveBibleIntroAction", "server action: saveFactAction", "server action: saveScenarioAction", "server action: saveScenarioSectionAction", "server action: loadScenarioSectionAction", "server action: saveSpotAction", "server action: saveColourCurveAction", "server action: saveColourRowAction", "server action: saveLexiconAction", "job: library.files.purge", "job: library.files.sweep (daily 03:17)", "purge step: files", "lookup: resolveSpot", "lookup: lexiconNote"]
loggers: [storyforge:library, storyforge:storage, storyforge:jobs, storyforge:books, storyforge:access]
events: [research.folder.created, research.folder.renamed, research.folder.deleted, research.folder.delete.refused, research.doc.created, research.doc.saved, research.doc.rejected, research.doc.deleted, research.upload.accepted, research.upload.refused, research.file.delete.failed, files.served, character.bible.saved, character.group.created, character.group.updated, character.group.deleted, character.created, character.updated, character.saved, character.moved, character.deleted, continuity.fact.created, continuity.fact.updated, continuity.fact.deleted, scenario.created, scenario.updated, scenario.saved, scenario.deleted, scenario.delete.refused, scenario.spot.created, scenario.spot.updated, scenario.spot.deleted, colour_script.saved, colour_script.row.created, colour_script.row.updated, colour_script.row.deleted, lexicon.entry.created, lexicon.entry.updated, lexicon.entry.deleted, library.conflict, library.files.purge, library.files.sweep, storage.put, storage.get, storage.delete, storage.list, storage.deletePrefix, storage.error, book.language.removed, book.limit, access.denied]
env: [STORAGE_DRIVER, STORAGE_DIR, S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_FORCE_PATH_STYLE, UPLOAD_QUOTA_MB, S3_TEST_ENDPOINT]
specs: [research-library, character-bible, scenarios, bilingual-lexicon, book-profile]
depends_on: [book-profile, auth]
keywords: [library, library tab, research, folders, upload, pdf, image, preview, storage, s3, seaweedfs, fs driver, sniffing, quota, rate limit, orphan sweep, truth label, character bible, characters, groups, names by stage, voice code, continuity, paragraph refs, scenarios, periods, spots, scenario#spot, anachronism traps, colour script, lexicon, footnotes, suggested key, tables, links, autosave]
---

# Private library

## What it does

Each book has a private library behind one **Library** tab (Concept · Library · Chapters · Profile), in the Desk's Research slot. Six sections share it:

- **Research:** folders (nested up to 5 levels) holding written documents (headings, tables, http/https/mailto links, autosaved) and uploaded PDFs and images (JPEG, PNG, WebP, GIF), each with an optional truth label from the book's list. PDFs show in a frame and images inline, with open and download buttons. "Cited by" stays empty until chapter plans exist (E05).
- **Characters:** the Character Bible: an intro, ordered groups with their own intro, and entries (character, group or note) with names by stage, a speech voice code, chapter pointers and an autosaved body. An entry's page lists its continuity facts.
- **Continuity:** facts by category (character, place, object, date, money, open thread) with paragraph references in cowriter's id scheme (`01.003`, `INT.002`, `03.014a`), an optional character, and filters.
- **Scenarios:** base places and their periods (`cachoeira`, `cachoeira--1868-1877`) with a description, anachronism traps and established details, and ordered spots addressable as `cachoeira#quay`.
- **Colour script:** the curve (rich text) and a table of rows in story order: scenario, chapters, dominant colour, accent, light, air, feeling, note.
- **Lexicon:** words and sayings with a key (suggested from the word), origin language, a term and a reader note per book language, used by and source; a table view with search.

Stories: E03/US-1 to US-4.

## How it works

**Domain module** `src/server/library/` follows E02's pattern: every function takes `actor` first and starts with `ownedBook` or `withBook` (`src/server/books/core.ts`). Child rows are always read through **`childIn(db, table, bookId, id)`** (also in `core.ts`), so an id from another book, or another author's, is "not found". Limits are checked inside the locked transaction (`checkLimit`, logs `book.limit`). Timestamps come from the database clock.

```mermaid
flowchart LR
  P[Library pages: _library/*.tsx] -->|server actions| A[library-actions.ts / itemAction]
  U[UploadForm: XHR + progress] -->|POST multipart| R[research/files route]
  A --> D[src/server/library/*]
  R --> D
  D --> DB[(Postgres: 0003_library)]
  D --> S[src/server/storage: fs or s3]
  F[file route: GET, owner only] --> D
  W[worker: library.files.purge, library.files.sweep] --> S
```

**Tables** (`0003_library`): `research_folder`, `research_doc`, `character_bible`, `character_group`, `character`, `continuity_fact`, `scenario`, `scenario_spot`, `colour_script`, `colour_script_row`, `lexicon_entry`. All cascade from `book`. Unique names and keys use indexes (case-insensitive folder names among siblings via an expression index; scenario keys and lexicon keys per book; spot keys per scenario). `research_doc.owner_id` (not in the plan's design) holds the author's id, so the upload quota and rate limit are one indexed query across all their books. Chapter pointers are a `uuid[]` checked against the book's chapters on write; a removed chapter shows as removed.

**Rich text.** `parseRichText(input, { nodes: "library", maxChars })` allows the Concept's nodes plus tables (cells hold paragraphs) and the link mark, with `href` limited to http, https and mailto (`isAllowedHref`, shared with the editor). The Concept set stays strict. The editor (`rich-text-editor.tsx`, `nodes` prop) loads TableKit and the link extension with the same protocol check, so a pasted `javascript:` link arrives as plain text and scripts and images are dropped. Long bodies (documents, entries, intro, scenario sections, curve) autosave through **`AutosaveDoc`**, shared with the Concept: 1 s debounce, one save in flight, retry on the next edit, flush on pagehide and unmount, "changed elsewhere" on a version conflict. It sends a plain JSON copy of the document, because TipTap builds some attrs objects without `Object.prototype` and React would send those to a server action as opaque references (a link's `href` arrived missing). Short rich fields (a spot's description, a group's intro) use `RichField`: the editor's JSON goes in a hidden field and is saved with its form.

**Scenario sections share one version.** A scenario's body, traps and established details are one row with one `version`, so the page shows one section at a time (`?part=`). All three editors use the doc key `scenario:<id>` with a load action: switching sections waits for the last save and catches up to its version, so no conflict appears.

**Forms** (`ActionForm` in `library-forms.tsx`) post to server actions and work without JavaScript. With JavaScript they run the action in a transition, because React resets a form after its `action` and a refused value would disappear with its error. A form that creates something remounts after it succeeds. Create actions redirect to the new item (`?sel=`). Small list buttons (move, delete) go through E02's `itemAction` with library ops added.

**Storage** (`src/server/storage/`): the `Storage` interface (`put`, `get`, `delete`, `list(prefix, {after, limit})`, `deletePrefix`) with two drivers. `fs` stores files under `STORAGE_DIR` with a `.type` file beside each and checks that every path stays inside. `s3` works with any S3-compatible service (`@aws-sdk/client-s3`, path-style optional). `getStorage()` wraps the driver and logs each call at debug level with the key masked. Keys are built only from ids: `u/<userId>/b/<bookId>/research/<docId>` (`keys.ts`); `assertKey` refuses anything else, and only `list` accepts the root `u/` (for the sweep), never `deletePrefix`. Development and tests use `fs`; production refuses `fs` and requires every `S3_*` variable (env validation), and the secret is redacted in logs. No MinIO: its free images stopped in 2025. The S3 test server is SeaweedFS 4.53, digest-pinned, as the `s3` service in `docker-compose.yml` (port 8333) and a `docker run` step in CI.

**Uploads** go to `POST /api/books/[bookId]/research/files` (multipart `file`, `folderId`, `title`), checked in this order:

1. Actor and `ownedBook`.
2. `Content-Length` over 25 MB + 64 KB → 413, before reading the body.
3. Type by **magic bytes** (`sniff.ts`): `%PDF-`, JPEG, PNG, `RIFF…WEBP`, GIF. The browser's type and the extension are ignored; SVG, HTML and anything else → 415.
4. Size per type (PDF 25 MB, images 10 MB) → 413.
5. Quota across all the author's books (`UPLOAD_QUOTA_MB`, default 1,024) → 507, and the rate limit of 30 uploads per 10 minutes → 429, both inside the transaction.
6. Insert the row, then `put`. If storage fails, the row is deleted and the route answers 502.

The answer is JSON `{ id }` (201) or `{ error, reason }`; a browser form post without JavaScript gets a 303 back to the document. The file name is cleaned (no paths or control characters, at most 200 characters) and the title defaults to the name without its extension.

**Serving** (`GET /api/books/[bookId]/files/[docId]`): owner only; missing, foreign and malformed ids are 404, signed out 401. Headers: the sniffed `Content-Type`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `Content-Disposition` inline (attachment with `?download=1`) with an ASCII name and a UTF-8 `filename*`, and for images `Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'`. The middleware lets signed-out API calls through to the route's own 401; a browser opening a file link signed out (GET with `Accept: text/html`) still goes to sign-in and comes back.

**Clean-up:**
- Deleting a document removes its file after the transaction commits; a failure logs `research.file.delete.failed` and is left to the sweep.
- `deleteBook` queues `library.files.purge` for `u/<owner>/b/<book>/`.
- The account purge's `files` step deletes `u/<userId>/`.
- The worker schedules **`library.files.sweep`** daily at 03:17. It lists `u/` in pages of 1,000 and deletes files whose document row is gone. This closes E01's "orphan sweep" gap.

**Truth labels** are text on the document. A label later removed from the book's list stays, shown with the chip "no longer in the list", until the author picks another.

**Language removal** (`removeLanguage`) strips that language's lexicon terms and notes in the same transaction (`stripLexiconLanguage`) and logs `lexiconStripped`.

**Lookups for later epics:** `resolveSpot(actor, bookId, "scenario#spot")` and `lexiconNote(actor, bookId, key, code)` return `{ found: true, … }` or `{ found: false, reason }` (`no-scenario`, `no-spot`, `bad-ref`, `no-entry`, `no-note`). E05, E06 and E08 use them.

**Pages** (`src/app/(app)/books/_library/`, private folder): one server component per section returns its panel and main column inside `LibraryShell`. The panel opens with the section switcher (above the page on narrow screens), then the section's list (folder tree, groups and entries, bases and periods) and collapsible "New …" forms. Lists use mono ids and chips. The lexicon and colour script use tables, which scroll inside their own frame on a phone.

## Logs

Ids, kinds and counts only: never titles, bodies, file names, names, facts, words or notes (`tests/integration/log-hygiene.test.ts` runs every library function with sentinel text). Useful lines:

- `research.upload.accepted` (`docId`, `type`, `bytes`, `ms`) and `research.upload.refused` (warn, `reason` type|size|quota|rate) share the upload's `requestId` with its `request` line.
- `storage.put|get|delete|list|deletePrefix` at debug, with the driver and the key masked as `u/…/b/…/research/…`; `storage.error` on failure.
- `library.files.purge` and `library.files.sweep` (`scanned`, `deleted`, `ms`) in `storyforge:jobs`.
- `access.denied` for another author's ids, `library.conflict` for a stale save.

Follow one upload: `grep '"requestId":"<id>"' logs/app.log`.

## Testing

Unit: `storage.test.ts`, `env-storage.test.ts`, and the library parts of `id-scheme.test.ts`, `rich-text.test.ts` and `middleware.test.ts`. Integration: `research`, `uploads`, `files-cleanup`, `characters` (with continuity), `scenarios` (with colour script), `lexicon`, `library-access` (the second author on every function, child ids from another book) and `log-hygiene`. `s3-contract.test.ts` runs when `S3_TEST_ENDPOINT` is set (`http://127.0.0.1:8333` locally with `docker compose up -d`; CI sets it). E2E: `tests/e2e/library.spec.ts`, against the production build with files in the SeaweedFS bucket `storyforge-e2e`. Fixtures: `tests/fixtures/files/` (a small PDF and PNG, an SVG with a script, HTML renamed to `.pdf`).

## Known gaps

- Uploaded images keep their EXIF metadata (location, camera); stripping it needs an image library.
- "Cited by" is always empty until chapter plans cite sources (E05).
- Folders can be renamed and deleted but not moved under another folder; documents move between folders.
- Research documents are listed by title in each folder; there is no manual order.
- Without JavaScript, a refused upload shows the route's JSON error instead of a page.
- E02's forms (profile, languages, parts, chapters) still reset to the saved values when the server refuses a value; the library forms keep what the author typed. Moving E02's forms to the same pattern is a small follow-up.
- A full page reload with unsaved edits can race the old page's final save and show "changed elsewhere"; the text stays on screen and "Reload" recovers it.
