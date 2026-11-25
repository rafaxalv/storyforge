---
feature: private-library
epic: E03
change: e03-private-library
status: draft
updated: 2026-11-25
# --- findability: keep these lists exact; agents grep them ---
files: [src/server/library/, src/server/storage/, src/server/db/schema/library.ts, src/app/(app)/books/[bookId]/library/, src/app/api/books/[bookId]/research/files/route.ts, src/app/api/books/[bookId]/files/[docId]/route.ts]
entrypoints: ["/books/[bookId]/library/[section]", "POST /api/books/[bookId]/research/files", "GET /api/books/[bookId]/files/[docId]", "job: library.files.purge", "job: library.files.sweep", "purge step: files"]
loggers: [storyforge:library, storyforge:storage, storyforge:jobs]
events: []
env: [STORAGE_DRIVER, STORAGE_DIR, S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_FORCE_PATH_STYLE, UPLOAD_QUOTA_MB]
specs: [research-library, character-bible, scenarios, bilingual-lexicon]
depends_on: [book-profile]
keywords: [library, research, folders, upload, pdf, image, storage, s3, truth label, character bible, characters, continuity, paragraph refs, scenarios, spots, colour script, lexicon, footnotes]
---

# Private library

_Draft written at plan time; finalized in the doc phase._

## What it does

The book's private library behind one Library tab: research (written and uploaded documents in folders, with truth labels), the Character Bible and its Continuity record, scenarios with spots, the colour script, and the Bilingual Lexicon. Stories: E03/US-1 to US-4.

## How it works

See `openspec/changes/e03-private-library/design.md` until this section is written.

## Known gaps

_To be filled in the doc phase._
