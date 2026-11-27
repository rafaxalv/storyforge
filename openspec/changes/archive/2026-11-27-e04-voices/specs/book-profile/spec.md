## MODIFIED Requirements

### Requirement: Author can manage book languages
The owner SHALL be able to add, rename and reorder languages, change which one is written-first, and remove any language except the written-first one. Removing a language SHALL remove its part and chapter titles, its lexicon terms and notes, and its language layer in every voice, after the owner confirms. The confirmation SHALL name what will be removed.

#### Scenario: Add and reorder
- **WHEN** the owner of a book with EN adds PT-BR "Português (Brasil)" and moves it above EN
- **THEN** the profile lists PT-BR then EN, and EN stays written-first

#### Scenario: Change written-first
- **WHEN** the owner marks PT-BR as written-first
- **THEN** PT-BR is the only written-first language

#### Scenario: Invalid or duplicate code
- **WHEN** the owner adds a language with code `english` or a code the book already has
- **THEN** a validation message is shown and no language is added

#### Scenario: Remove the written-first language
- **WHEN** the owner tries to remove the written-first language
- **THEN** it is refused with a message to pick another written-first language first

#### Scenario: Remove a language with titles
- **WHEN** the owner removes PT-BR after confirming, and chapters had PT-BR titles
- **THEN** PT-BR is gone from the profile and those chapters show no PT-BR title

#### Scenario: Remove a language with lexicon notes
- **WHEN** the owner removes PT-BR after confirming, and lexicon entries had PT-BR terms or notes
- **THEN** those entries keep their other languages and show no PT-BR term or note

#### Scenario: Remove a language with voice layers
- **WHEN** the owner removes PT-BR after confirming, and voices had PT-BR language layers
- **THEN** those voices keep their other layers and show no PT-BR layer, and their saved versions are unchanged
