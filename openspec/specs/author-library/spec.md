# author-library Specification

## Purpose
Gives each book an Author Library: the reference authors its voices are built from, each with the 31 framework scores and reasons, descriptive tags, a portrait and a source.

## Requirements

### Requirement: Author Library list
The Author Library section of Writing styles SHALL list the book's reference authors by name, each with its work and how many of the 31 dimensions it scores ("18 of 31 scores"). The owner SHALL be able to add, edit and delete entries. A book SHALL have at most 100 entries.

#### Scenario: Empty library
- **WHEN** the owner opens the Author Library of a book with no entries
- **THEN** the panel says there are no reference authors yet and offers to add one

### Requirement: Author Library entries
An entry SHALL have:
- a name (1–120 characters, unique in the book, case-insensitive);
- a work (up to 200 characters);
- person, addressed to, form and literacy-of-voices tags (each up to 200 characters);
- a portrait (up to 4,000 characters: style, what to read, what it suits);
- a source (up to 500 characters);
- for each of the 31 dimensions, either no score or a whole-number score of 1–5, with an optional one-line reason (up to 300 characters).

#### Scenario: Add an author
- **WHEN** the owner adds "Stephen King", work "The Body", scores 18 dimensions with reasons, and writes a portrait
- **THEN** the list shows "Stephen King · The Body · 18 of 31 scores", and the entry shows the scores by group with their reasons and the portrait

#### Scenario: Bad score or duplicate name
- **WHEN** the owner submits a score of 6, or a second entry named "stephen king"
- **THEN** a validation message is shown and nothing is saved

### Requirement: Links from voices
A voice's core reference authors and texture blend authors SHALL be able to link to an Author Library entry. Deleting an entry SHALL keep the name and weight in those voices and remove only the link.

#### Scenario: Delete a linked author
- **WHEN** `NARR-KING` lists "Stephen King" 60 % linked to the entry, and the owner deletes the entry
- **THEN** `NARR-KING` still lists "Stephen King" 60 %, no longer linked

### Requirement: Author Library is private
The Author Library SHALL be readable and changeable only by the book's owner; anyone else SHALL get not found.

#### Scenario: Another author's library
- **WHEN** a second author opens or changes an Author Library entry of the first author's book
- **THEN** they get not found and nothing changes
