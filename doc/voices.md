---
feature: voices
epic: E04
change: e04-voices
status: draft
updated: 2026-11-27
# --- findability: keep these lists exact; agents grep them ---
files: [src/server/voices/, src/shared/voice.ts, src/shared/texture-measures.ts, src/shared/framework.ts, src/client/dim-slider.tsx, src/app/(app)/books/[bookId]/styles/, src/server/db/schema/voices.ts]
entrypoints: ["/books/[bookId]/styles/voices", "/books/[bookId]/styles/authors", "/books/[bookId] (Chapters panel: Writing style)"]
loggers: [storyforge:voices, storyforge:voices:chapter]
events: [voice.created, voice.saved, voice.conflict, voice.refused, voice.version.saved, voice.version.refused, voice.deleted, voice.delete.refused, voices.limit, chapter.style.voice.set, chapter.tuning.saved, chapter.tuning.refused, chapter.style.status, chapter.texture.saved, author.entry.created, author.entry.updated, author.entry.deleted]
env: []
specs: [voices, chapter-writing-style, author-library, book-profile, character-bible]
depends_on: [book-profile, private-library]
keywords: [voice, writing style, narrator, speech voice, 31 dimensions, framework, tuning, language layer, texture targets, author library, version, change log]
---

# Voices & chapter writing styles

## What it does

Draft — written with the plan (E04), finalized after the code. Voices on the fixed 31-dimension framework with rules, texture, language layers and numbered versions; each chapter's voice in use and per-voice tuning; the book's Author Library. See [proposal](../openspec/changes/e04-voices/proposal.md) and [design](../openspec/changes/e04-voices/design.md).

## How it works

To be written after the code.

## Logs & debugging

To be written after the code.

## Known gaps

- No sample sentences on slider tips (cowriter's Desk has them; the framework here has poles only).
- No blend, Claude rules or test paragraphs until the voice lab (E09); no texture measurement until E12.
