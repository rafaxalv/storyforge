# voices Specification

## Purpose
Lets an author define a book's voices as cowriter does: on the fixed 31-dimension framework, with rules, texture, one language layer per book language, and numbered versions with a change log.

## Requirements

### Requirement: Writing styles tab
A book SHALL have a Writing styles tab in its top bar between Library and Chapters. Its left panel SHALL switch between two sections, Voices and Author Library, and list the section's items. Selecting an item SHALL show it in the main area, and the selection SHALL be kept in the address so a reload shows the same item.

#### Scenario: Open a voice
- **WHEN** the owner opens Writing styles, picks Voices and selects `NARR-KING`
- **THEN** the panel lists the book's voices with mono ids and names, `NARR-KING` is marked selected, and the main area shows its editor; after a reload the same voice is shown

#### Scenario: No voices yet
- **WHEN** the owner opens Voices in a book with no voices
- **THEN** the panel says there are no voices yet and offers New voice

### Requirement: Voice identity
A voice SHALL have an id that is unique in the book, 3–40 characters of capital letters, digits and hyphens, and that matches its type:
- `NARR-…` for a narrator;
- `AUTHOR-…` for an author voice;
- `BASE-…` for a base voice or a base speech;
- `CHAR-…-SPEECH` for a character speech;
- `DOC-…` for a document voice.

The id SHALL NOT change after creation. A book SHALL have at most 50 voices.

#### Scenario: Create a narrator
- **WHEN** the owner creates `NARR-KING` "Narrator King" of type narrator
- **THEN** it is listed as `NARR-KING · draft` with its name, and its editor opens

#### Scenario: Id does not match the type
- **WHEN** the owner creates a character speech with id `LUZIA-SPEECH` or a narrator with id `narr king`
- **THEN** a validation message shows the expected form (for example `CHAR-LUZIA-SPEECH`) and nothing is created

#### Scenario: Duplicate id
- **WHEN** the owner creates a voice with an id the book already has
- **THEN** a validation message says the id is taken and nothing is created

#### Scenario: Copy a voice
- **WHEN** the owner creates `NARR-KING-2` as a copy of `NARR-KING`
- **THEN** the new voice has the same dimensions, rules, texture and language layers, starts as draft with no versions, and `NARR-KING` is unchanged

### Requirement: Voice profile fields
A voice SHALL have:
- a name (1–120 characters);
- a status: draft, active or retired (new voices are draft);
- "Who and when" and "Based on" texts (each up to 4,000 characters);
- the five framework tags (narrative person, addressed to, form, literacy, language), each from the framework's options or empty, plus an optional literacy note.

#### Scenario: Edit the profile
- **WHEN** the owner sets `NARR-KING`'s status to active, form to "spoken telling" and writes "Who and when"
- **THEN** the panel lists `NARR-KING` without "· draft" and the profile shows the tag and the text after a reload

### Requirement: Thirty-one dimensions
A voice SHALL have the 31 framework dimensions in groups A–G, shown with their numbers, names and the two pole labels. Each dimension SHALL be either not set or have a whole-number base and range (min, max) with 1 ≤ min ≤ base ≤ max ≤ 5, and an optional note (up to 300 characters). Each group SHALL show how many of its dimensions are set. The editor SHALL show each dimension's five points, its range as a band and its base as the selected point.

#### Scenario: Set a dimension
- **WHEN** the owner sets dimension 1 Narrative distance to base 4 with range 3–5 and a note
- **THEN** the dimension shows base 4, a band from 3 to 5 and the note, and group A shows one more set dimension

#### Scenario: Base outside the range
- **WHEN** the owner submits base 2 with range 3–5, or a value of 0 or 6
- **THEN** a validation message is shown and the dimension keeps its previous values

#### Scenario: Moving the base keeps the range width
- **WHEN** a dimension has base 3 with range 2–4 and the owner moves the base to 5
- **THEN** the range becomes 4–5, clipped to the scale

### Requirement: Rule sets
A voice SHALL have four rule sets: voice rules, conveying feeling, narrative technique and scene architecture. Each set SHALL be an ordered list of up to 20 rules. A rule has a title (1–200 characters) and why, do and don't texts (each up to 2,000 characters). The owner SHALL be able to add, edit, reorder and remove rules.

#### Scenario: Add and reorder rules
- **WHEN** the owner adds two voice rules and moves the second above the first
- **THEN** they are shown numbered 1 and 2 in the new order with their title, why, do and don't

### Requirement: Reference authors and notes
A voice SHALL have up to 10 core reference authors. Each has a name, a whole-number weight of 1–100 % and a why, and can be linked to an Author Library entry. The editor SHALL show the weights' total and a note when it is not 100. A voice SHALL also have neighbour voices and open decisions as texts (each up to 4,000 characters).

#### Scenario: Weights that do not add up
- **WHEN** the owner gives two reference authors weights 50 and 30
- **THEN** both are kept and the editor shows a total of 80 % with a note that it is not 100

### Requirement: Texture section
A voice SHALL have a Texture section with:
- a blend: up to 10 model authors with weights of 1–100 %;
- pattern caps: up to 12, each 1–500 characters;
- writer guidance: up to 12 items, each 1–1,000 characters.

#### Scenario: Write the texture section
- **WHEN** the owner adds a blend of two authors at 60 % and 40 %, three pattern caps and two guidance items
- **THEN** they are shown in that order after a reload

### Requirement: Language layers
A voice SHALL have one language layer per book language, in the book's language order. A layer SHALL have:
- up to 10 references with weights of 1–100 %;
- vocabulary, phrase-building, address and dialogue, literacy markers (≤ 4,000 characters each);
- up to 20 language rules (≤ 1,000 characters each);
- a function-word profile (≤ 2,000) and a reference paragraph (≤ 6,000).

An empty layer SHALL be shown as not written yet. A language added later SHALL appear as an empty layer.

#### Scenario: New book language
- **WHEN** the owner adds PT-BR to a book whose voices have EN layers
- **THEN** each voice shows an empty PT-BR layer after EN

### Requirement: Language offsets
A language layer SHALL have at most one offset per dimension, only on dimensions 4, 5, 6, 7 and 11. Each offset is −1 or +1 and has a reason (1–500 characters).

#### Scenario: Offset on an allowed dimension
- **WHEN** the owner adds to the EN layer an offset of +1 on 4 Orality with a reason
- **THEN** the layer lists "4 Orality +1" with the reason

#### Scenario: Offset refused
- **WHEN** the owner adds an offset of +2 on dimension 4, an offset on dimension 12, or an offset with no reason
- **THEN** a validation message says offsets are −1 or +1 with a reason, only on 4, 5, 6, 7 and 11, and the layer is unchanged

### Requirement: Texture targets
A language layer's texture targets SHALL be rows keyed by the fixed list of cowriter measure labels (for example "Sentence length: average (words)", "Named emotions per 1,000 words"), each label at most once per layer. A row has a target number, an optional range (low ≤ target ≤ high) and a note (up to 300 characters). Rows SHALL be shown in the order of the fixed list. A layer with no rows SHALL say it is not measured yet.

#### Scenario: Add a target
- **WHEN** the owner adds "Sentence length: average (words)" with target 14.2, range 11–17 and note "Anchor: King"
- **THEN** the EN layer's table shows that row

#### Scenario: Unknown measure or bad range
- **WHEN** a target is submitted with a label that is not in the list, a label the layer already has, or a range whose low is above the target
- **THEN** a validation message is shown and the table is unchanged

### Requirement: Voice versions
Edits SHALL change a voice's working copy. Save version SHALL record a snapshot of the whole voice with a change-log line (1–500 characters) and the date, numbered `0.1`, then `0.2` … `0.10`, or the next whole number (`1.0`) for a major version. It SHALL be refused when nothing changed since the last version, and past 500 versions. The editor SHALL show the current version and whether the working copy has changed since.

#### Scenario: Save the first version
- **WHEN** the owner saves `NARR-KING` with the change-log line "First profile from the blend"
- **THEN** the editor shows version 0.1 with no unsaved changes, and the history lists 0.1 with the line and the date

#### Scenario: Nothing to save
- **WHEN** the owner saves a version with no changes since the last version
- **THEN** it is refused with a message that nothing changed

#### Scenario: Stale edit
- **WHEN** the owner edits a voice in two tabs and saves in the second after the first saved
- **THEN** the second save is refused with a message to reload, and the first save is kept

### Requirement: Version history
A voice's history SHALL list its versions newest first. Each shows its number, date and change-log line, the dimensions whose base or range changed (old → new), and the names of the other sections that changed.

#### Scenario: Dimension diff
- **WHEN** after 0.1 the owner moves dimension 5 from base 2, range 1–3 to base 3, range 2–4, edits a voice rule and saves "Longer sentences"
- **THEN** the history lists 0.2 with "5 Sentence length and rhythm: 2 (1–3) → 3 (2–4)" and "Voice rules" as changed

### Requirement: Delete a voice
The owner SHALL be able to delete a voice that no chapter has as its voice in use, after confirming. Deleting it SHALL remove its versions and its chapter settings. A voice in use SHALL NOT be deleted; the refusal names how many chapters use it. Character entries that pointed at a deleted voice SHALL keep the code and show it as having no voice yet.

#### Scenario: Delete a voice in use
- **WHEN** the owner deletes `NARR-KING`, which chapters 01 and 02 use
- **THEN** it is refused with a message that two chapters use it

#### Scenario: Delete an unused speech voice
- **WHEN** the owner deletes `CHAR-LUZIA-SPEECH` after confirming, and Luzia's entry points at it
- **THEN** the voice is gone and Luzia's page shows `CHAR-LUZIA-SPEECH` as no voice yet

### Requirement: Voices are private to the book's owner
Every voice, version and history SHALL be readable and changeable only by the book's owner. Anyone else SHALL get the same not-found answer as for a book that does not exist.

#### Scenario: Another author's voice
- **WHEN** a second author opens or changes a voice of the first author's book by its address or id
- **THEN** they get not found and nothing changes
