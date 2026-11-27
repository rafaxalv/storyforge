## MODIFIED Requirements

### Requirement: Entry details
An entry SHALL also have optional names by stage (up to 12 pairs of stage and name), an optional speech-voice code in the voice code form (capital letters, digits and hyphens, for example `CHAR-LUZIA-SPEECH`) and optional chapter pointers to chapters of this book. The entry form SHALL offer the book's character and base speech voices, and still accept a code that has no voice yet. When the book has a voice with the entry's code, the code SHALL link to that voice; otherwise it SHALL be shown as having no voice yet.

#### Scenario: Names by stage
- **WHEN** the owner gives an entry the stages "ch. 1–3: the menino" and "ch. 4–9: the soldier"
- **THEN** both pairs are shown, in that order

#### Scenario: Pointer to a removed chapter
- **WHEN** a chapter an entry points to is removed in the outline
- **THEN** the pointer stays and is shown as removed

#### Scenario: Invalid voice code
- **WHEN** the owner enters the speech-voice code `luzia speech`
- **THEN** a validation message asks for capital letters, digits and hyphens (for example `CHAR-LUZIA-SPEECH`)

#### Scenario: Linked speech voice
- **WHEN** Luzia's entry has `CHAR-LUZIA-SPEECH` and the book has that voice
- **THEN** her page shows the code as a link that opens the voice in Writing styles

#### Scenario: Speech voice not created yet
- **WHEN** Luzia's entry has `CHAR-LUZIA-SPEECH` and the book has no such voice
- **THEN** her page shows the code with "no voice yet"
