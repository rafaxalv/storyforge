# character-bible Specification

## Purpose
The book's Character Bible (an intro, groups by stage, and entries for characters, groups of minor characters and notes) and its Continuity record of facts the text has established, tied to paragraph ids.

## Requirements

### Requirement: Bible intro and groups
The Characters section SHALL have one rich-text intro for the whole Bible (how to use it, the book's rules about characters) and ordered groups, each with a title (1–120 characters) and a rich-text intro (for example "Before the war: Bahia, 1846–1865" with its setting). The owner SHALL be able to edit the intro, and add, rename, reorder and delete groups; deleting a group SHALL move its entries to "No group".

#### Scenario: Groups by stage
- **WHEN** the owner adds the groups "Benedito and his family" and "Before the war"
- **THEN** the panel lists entries under those groups, in that order

#### Scenario: Delete a group with entries
- **WHEN** the owner deletes a group that holds three entries
- **THEN** the group is gone and the three entries are listed under "No group"

### Requirement: Character entries
An entry SHALL be of kind character, group entry (several minor characters in one entry) or note (for example Themes or the fact map). Each entry SHALL have a name (1–120 characters), an optional group and a rich-text body of up to 50,000 characters with the library formats. Entries SHALL be ordered within their group and saved with a version check. A book SHALL have at most 500 entries.

#### Scenario: Add a character
- **WHEN** the owner adds "Luzia" in "Benedito and his family" with speech voice `CHAR-LUZIA-SPEECH`, chapters 01, 02 and INT, and a body of bullets
- **THEN** the panel shows Luzia in that group with a mono voice code, and her page shows the bullets and chapter pointers 01, 02, INT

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

### Requirement: Continuity record
The Continuity section SHALL hold facts the book's text has established. Each fact SHALL have a category (character, place, object, date, money, open thread), a text of 1–2,000 characters, zero or more paragraph references in the book's ID scheme (`03.014`, `00.001`, `INT.002`, `03.014a`), and optionally one character entry. A book SHALL have at most 5,000 facts.

#### Scenario: Add a fact
- **WHEN** the owner adds a character fact "Luzia's Yoruba name is never given" with refs `01.003` and `01.017` and character Luzia
- **THEN** it is listed under Character with the refs in mono, and on Luzia's page under her continuity

#### Scenario: Bad paragraph reference
- **WHEN** the owner adds the reference `3.14` or `03-014`
- **THEN** a validation message shows the expected form (`03.014`) and the fact is not saved

### Requirement: Continuity view
Facts SHALL be listed by category, oldest first, and can be edited and deleted. The section SHALL be able to show only the facts of one category or one character, and a character's page SHALL list its facts.

#### Scenario: Filter
- **WHEN** the owner filters by the category Money
- **THEN** only money facts are listed
