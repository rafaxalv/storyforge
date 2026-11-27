# scenarios Specification

## Purpose
The book's scenarios: places and their periods with addressable spots, anachronism traps and what the text has established, and the colour script that sets each place's palette along the story.

## Requirements

### Requirement: Scenarios
A scenario SHALL be either a base (a place) or a period of a base, with a key unique in the book (lowercase letters, digits and hyphens, `--` allowed between place and period, for example `cachoeira--1868-1877`; 1–80 characters) and a place name (1–120 characters); a period also has its base and a period text (for example "c. 1868–1877"). The panel SHALL list bases with their periods under them. A base can be deleted only when it has no periods. A book SHALL have at most 300 scenarios.

#### Scenario: Base and period
- **WHEN** the owner creates the base `cachoeira` and the period `cachoeira--1868-1877` of it
- **THEN** the panel shows cachoeira with the period under it

#### Scenario: Invalid or duplicate key
- **WHEN** the owner uses the key `Cachoeira 1868` or a key the book already has
- **THEN** a validation message is shown and nothing is saved

#### Scenario: Delete a base with periods
- **WHEN** the owner deletes a base that still has a period
- **THEN** it is refused with a message to delete or move the periods first

### Requirement: Scenario content
A scenario SHALL have a truth line, a "used by" line, a rich-text body (up to 100,000 characters, library formats), and rich-text "Anachronism traps" and "Established in the text" sections. Saves SHALL be versioned like the Concept.

#### Scenario: Traps and established details
- **WHEN** the owner writes two anachronism traps and one established detail on `cachoeira--1868-1877` and reloads
- **THEN** both sections show what was written, apart from the body

### Requirement: Spots
A scenario SHALL have ordered spots, each with a key unique in that scenario (lowercase letters, digits and hyphens, 1–60 characters) and a rich-text description (up to 10,000 characters). A spot SHALL be addressable as `<scenario key>#<spot key>`, and the domain SHALL resolve such a reference to the spot or report it missing. Renaming a spot key SHALL be allowed; references stored later (scene cards, E05) are updated by those epics.

#### Scenario: Add spots
- **WHEN** the owner adds the spots `quay` and `market` to `cachoeira`
- **THEN** they show in order, each with its reference `cachoeira#quay` and `cachoeira#market`

#### Scenario: Resolve a reference
- **WHEN** a lookup asks for `cachoeira#quay` and for `cachoeira#bridge`
- **THEN** the first returns the quay spot and the second reports it missing

### Requirement: Colour script
Each book SHALL have one colour script: a rich-text "curve" and ordered rows. Each row SHALL have an optional scenario (a row whose scenario is deleted keeps its text), a label, and text fields for chapters, dominant colour, accent, light, air, feeling and note (up to 500 characters each). Rows can be added, edited, reordered and deleted. A book SHALL have at most 300 rows.

#### Scenario: Rows in story order
- **WHEN** the owner adds rows for `engenho--1845-1858` and `cachoeira--1859-1865` and moves the second above the first
- **THEN** the table shows them in the new order with all seven fields

#### Scenario: Scenario deleted
- **WHEN** the scenario of a row is deleted
- **THEN** the row stays with its text and shows that its scenario is gone
