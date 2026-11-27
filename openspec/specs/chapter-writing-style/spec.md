# chapter-writing-style Specification

## Purpose
Lets an author set each chapter's voice in use and, per voice, its tuning, reason, status and texture overrides, within the voice's ranges, as cowriter's chapter writing styles do.

## Requirements

### Requirement: Voice in use
A selected chapter's panel in the Chapters tab SHALL have a Writing style section. It SHALL show the chapter's voice in use, or "no voice yet". The owner SHALL be able to pick any of the book's voices except character and base speech voices. The chapter's cell SHALL show the voice id in mono.

#### Scenario: Pick a voice
- **WHEN** the owner selects chapter 01 and picks `NARR-KING`
- **THEN** the panel shows `NARR-KING` in use with its dimensions, and the chapter's cell shows `NARR-KING`

#### Scenario: Speech voices are not offered
- **WHEN** the book has `CHAR-LUZIA-SPEECH` and `NARR-KING`
- **THEN** the voice choice offers `NARR-KING` and not `CHAR-LUZIA-SPEECH`

### Requirement: Settings per voice
A chapter SHALL keep its settings separately for each voice it has used. Each setting holds:
- a tuning: whole-number offsets from the voice's base, per dimension;
- a reason (up to 2,000 characters);
- a status: to settle or settled (new settings start as to settle);
- texture overrides.

Switching the voice in use SHALL keep every voice's settings. Switching back SHALL show them again.

#### Scenario: Switch and switch back
- **WHEN** chapter 01 uses `NARR-KING` tuned +1 on 8 Sensory detail, and the owner switches to `NARR-HEMNGY` and then back
- **THEN** `NARR-KING` still shows +1 on 8 with its reason and status

#### Scenario: Settle the tuning
- **WHEN** the owner marks chapter 01's `NARR-KING` setting settled
- **THEN** the panel shows settled after a reload

### Requirement: Tuning within the range
The panel SHALL show the dimensions in groups A–G as sliders. Each slider shows the voice's base as a ring, its range as a band, the chapter's value and the offset (for example `4 (+1)`). A slider SHALL stay inside the voice's range and within 1–5. Dimensions the voice has not set SHALL NOT be tunable. Reset to voice base SHALL clear the tuning.

#### Scenario: Tune inside the range
- **WHEN** `NARR-KING` has 8 Sensory detail at base 3, range 2–4, and the owner moves chapter 01's slider to 4
- **THEN** the panel shows `4 (+1)` and the tuning line lists "Sensory detail +1"

#### Scenario: Slider stops at the range
- **WHEN** the owner tries to move the same slider to 5 without an override
- **THEN** it stays at 4 and a hint says the chapter is limited to 2–4 and the voice can be changed in Writing styles

### Requirement: Overrides outside the range
To go outside the voice's range, the owner SHALL turn the dimension into an explicit override, still within 1–5. An override SHALL be saved only while the setting has a reason, and SHALL be shown as outside the range. A value that a later range change leaves outside SHALL be kept and shown as outside.

#### Scenario: Override needs a reason
- **WHEN** the owner overrides 8 to 5 while the setting's reason is empty
- **THEN** it is refused with a message asking for a reason; after a reason is written, the override saves and shows as outside the range

#### Scenario: Range narrowed later
- **WHEN** a chapter is tuned to 4 on dimension 8 and the voice's range for 8 is later changed to 2–3
- **THEN** the chapter keeps 4, shown as outside the range

### Requirement: Scene dimensions are read-only
Dimensions 19, 20, 27, 28, 29 and 30 SHALL be shown at the voice's base and range but SHALL NOT be tunable at chapter level; a note SHALL say scene cards set them. A tuning sent for them SHALL be refused.

#### Scenario: Scene dimension locked
- **WHEN** the owner views 28 Scene opening in chapter 01's writing style, or a request tunes it
- **THEN** the slider is shown disabled with the note, and the request is refused without changing the setting

### Requirement: Texture overrides
A chapter's setting for a voice SHALL have up to 20 texture overrides. Each is a measure from the fixed list of cowriter measure labels (at most once per setting), with a target and an optional range (low ≤ target ≤ high).

#### Scenario: Add an override
- **WHEN** the owner adds "Sound words per 1,000" = 4.5 with range 3–6 to chapter 05's `NARR-KING` setting
- **THEN** the panel lists it, and it is kept when the voice in use is switched and back

#### Scenario: Bad override
- **WHEN** an override is submitted with an unknown measure or a range that does not contain the target
- **THEN** a validation message is shown and the setting is unchanged

### Requirement: Chapter writing style is private
Chapter writing styles SHALL be readable and changeable only by the book's owner. A voice or chapter from another book SHALL be treated as not found.

#### Scenario: Another author's chapter
- **WHEN** a second author sets a voice or tuning on the first author's chapter, or the owner uses a voice id from another book
- **THEN** the answer is not found and nothing changes
