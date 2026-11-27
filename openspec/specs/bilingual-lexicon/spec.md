# bilingual-lexicon Specification

## Purpose
The book's Bilingual Lexicon: words and sayings kept from other languages, with a term and a reader note per book language, looked up by an ASCII key for footnotes.

## Requirements

### Requirement: Lexicon entries
A lexicon entry SHALL have a key in plain ASCII (lowercase letters, digits and hyphens, 1–60 characters) unique in the book, a kind (word or saying), the word or saying as written in the text (1–200 characters), and its origin language (free text, for example "PT (Corumbá)" or "Yoruba"; up to 60 characters). A book SHALL have at most 3,000 entries.

#### Scenario: Add an entry
- **WHEN** the owner adds the word "senzala", origin PT, with the EN note "The slave quarters of a Brazilian estate."
- **THEN** it is listed with the key `senzala` and the EN note, and no PT-BR note

#### Scenario: Invalid or duplicate key
- **WHEN** the owner saves the key `capitão` or a key the book already has
- **THEN** a validation message is shown and nothing is saved

### Requirement: Per-language terms and notes
For each book language an entry SHALL have an optional term (up to 200 characters) and an optional reader note (up to 2,000 characters, plain text), plus "used by" and "source" lines (up to 500 characters each). When the owner types a word without a key, the key SHALL be suggested from the word: accents removed, spaces and slashes to single hyphens, lowercase.

#### Scenario: Suggested key
- **WHEN** the owner types the word "Sinhô / Sinhá" with no key
- **THEN** the suggested key is `sinho-sinha`

### Requirement: Lexicon view
The Lexicon section SHALL list entries as a table sorted by key, with words and sayings as separate groups, a column for each book language's note, and a search over keys and words. Selecting a row SHALL open the entry in the panel for editing.

#### Scenario: Search
- **WHEN** the owner searches "cach"
- **THEN** only entries whose key or word contains "cach" are listed (for example cachaça)

### Requirement: Lookup by key
The domain SHALL resolve a key to its entry and, for a given book language, the note to use as a footnote. A missing key or a missing note in that language SHALL be reported as such, never as an empty note.

#### Scenario: Note in a language
- **WHEN** a lookup asks for `senzala` in EN and in PT-BR
- **THEN** EN returns "The slave quarters of a Brazilian estate." and PT-BR reports that there is no PT-BR note

#### Scenario: Unknown key
- **WHEN** a lookup asks for `no-such-word`
- **THEN** it reports the key as missing
