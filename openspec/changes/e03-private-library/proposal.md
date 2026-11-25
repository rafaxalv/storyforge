## Epic

E03 - Private library (see [EPICS.md](../../../EPICS.md#e03--private-library))

## Why

A cowriter book keeps everything it rests on beside its text: research with truth labels and sources, a Character Bible with its Continuity record, scenarios (places by period with spots, anachronism traps and what the text has established), a colour script, and a Bilingual Lexicon whose notes become footnotes (PRD FR-12–16, US-9–11). Later epics read all of it:
- plan sources cite research (E05);
- scene cards point at `scenario#spot` and at characters (E05);
- drafts resolve `[^key]` footnotes from the lexicon (E06);
- import and export move it to and from cowriter files (E07);
- Claude's briefs carry continuity and lexicon (E08+).

storyforge needs the library before any of those.

## What Changes

- **Library tab** in the book's top bar, in the Desk's Research slot (Concept · Library · Chapters · Profile). Its left panel switches between six sections and lists the section's items; the main area shows the selected item, as the Manuscript Desk does. The sections are:
  - Research
  - Characters
  - Continuity
  - Scenarios
  - Colour script
  - Lexicon
- **Research:**
  - nested folders;
  - documents written in the app (rich text with tables and links) or uploaded (PDF, JPEG, PNG, WebP, GIF);
  - an optional truth label per document, from the book's list;
  - uploaded files previewed in the page;
  - "Cited by" on each document (empty until plan sources arrive in E05).
- **Characters:** a Bible intro, groups (stages such as "Before the war") and entries. An entry is one of three kinds: a character, a group entry for several minor characters, or a note (themes, fact map). Each entry has:
  - names by stage;
  - a speech-voice slot (a voice code, linked once E04 lands);
  - chapter pointers;
  - a rich-text body.
- **Continuity:** facts by category (character, place, object, date, money, open thread). Each fact has text, paragraph-id references (`03.014`, `INT.002`, `03.014a`; format checked now, linked once E06 lands) and an optional character.
- **Scenarios:** base places and periods of a place. Each scenario has:
  - a key, place, period, truth line and "used by";
  - a rich-text body;
  - **spots** (`key` + text), addressable as `scenario#spot`;
  - anachronism traps and an established-in-the-text section.
- **Colour script:** the curve (rich text) plus ordered rows per scenario (chapters, dominant colour, accent, light, air, feeling, note).
- **Lexicon:** entries with an ASCII key, word or saying, its origin language, a term and a reader note per book language, "used by" and source. Entries can be looked up by key, for footnotes later.
- **Object storage:** a storage module with an S3 driver (production) and a filesystem driver (development and tests).
  - Uploads are checked by size, by type (sniffed from the content, never trusted from the browser) and against a per-author quota.
  - Files are served only to their owner, through an authenticated route.
  - Files are removed with their document, their book and their author's account (a purge step, plus a sweep for orphans).
- **Rich text:** the node set is extended for library documents with tables and links (http, https and mailto only).
- **New tables:** `research_folder`, `research_doc`, `character_bible`, `character_group`, `character`, `continuity_fact`, `scenario`, `scenario_spot`, `colour_script`, `colour_script_row`, `lexicon_entry`. All cascade from `book`.

## User Stories

- **US-1** As an author, I want research documents in folders (Markdown edited in-app, PDFs and images uploaded) with truth labels, so that sources live with the book.
  - Acceptance: folder tree; Markdown editor; PDF/image upload to object storage with preview; truth label per document; "cited by" list (filled once E05 lands).
- **US-2** As an author, I want a Character Bible (characters by stage and group, bullets, chapter pointers, a speech-voice slot) and a Continuity record linked to paragraph ids.
  - Acceptance: CRUD for characters and continuity facts by category; paragraph refs stored as ids (resolved to links once E06 lands).
- **US-3** As an author, I want scenarios (place, period, spots, anachronism traps, established-in-text) and a colour script.
  - Acceptance: CRUD; spots addressable as `scenario#spot` for scene cards.
- **US-4** As an author, I want a Bilingual Lexicon with a term and reader note per book language.
  - Acceptance: CRUD; ASCII key validated; lookup by key used later by footnotes.

## Capabilities

### New Capabilities
- `research-library`: research folders and documents (written and uploaded), truth labels, file storage, upload limits, private file serving, file clean-up.
- `character-bible`: the Bible intro, groups, character entries, and the Continuity record.
- `scenarios`: base and period scenarios with spots, traps and established details; the colour script.
- `bilingual-lexicon`: lexicon entries with per-language terms and notes, key lookup.

### Modified Capabilities
- `book-profile`: removing a language also strips its lexicon terms and notes, as it already strips part and chapter titles.

## Impact

- **New code:**
  - `src/server/library/` (research, characters, continuity, scenarios, colour script, lexicon);
  - `src/server/storage/` (drivers, keys, sniffing, quota);
  - an owner-only file route and an upload route under `src/app/api/books/[bookId]/files/`;
  - pages under `src/app/(app)/books/[bookId]/library/`;
  - migration `0003_library`.
- **Changed:**
  - `src/shared/rich-text.ts` (a library node set with tables and links);
  - `src/client/rich-text-editor.tsx` (table and link extensions where allowed);
  - `src/shared/id-scheme.ts` (paragraph-id format);
  - the book layout's tabs;
  - `src/server/books/languages.ts` (strips the lexicon on language removal);
  - the worker (file purge and orphan sweep jobs).
- **Dependencies:** `@aws-sdk/client-s3`, `@tiptap/extension-table` (exact pins).
- **New environment:**
  - `STORAGE_DRIVER` (`fs` or `s3`; production requires `s3`) and `STORAGE_DIR` (fs);
  - `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (secret), `S3_FORCE_PATH_STYLE`;
  - `UPLOAD_QUOTA_MB`.
- **Out of scope:**
  - the public library (E09);
  - plan sources citing documents (E05 fills "cited by");
  - speech voices themselves (E04);
  - resolving paragraph refs to text (E06);
  - import and export (E07);
  - Claude help on scenarios or speech voices (after v1);
  - the lexicon's "Translation choices" table (E07 decides where it lives).
