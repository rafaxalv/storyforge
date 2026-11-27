# research-library Specification

## Purpose
The book's research: documents written in the app or uploaded as PDFs and images, in folders, with truth labels, stored privately and cleaned up with the book; plus the Library tab that holds the whole private library.

## Requirements

### Requirement: Library tab and sections
Every book SHALL have a Library tab between Concept and Chapters. Its left panel SHALL switch between the sections Research, Characters, Continuity, Scenarios, Colour script and Lexicon and list the open section's items; selecting an item SHALL show it in the main area. The open section and item SHALL be part of the URL, so reloading keeps them. All library data SHALL be private to the book's owner, like the rest of the book.

#### Scenario: Open a section and an item
- **WHEN** the owner opens Library, picks Scenarios and selects "Cachoeira"
- **THEN** the panel lists the book's scenarios with Cachoeira highlighted, the main area shows it, and a reload shows the same

#### Scenario: Another author's library
- **WHEN** another author opens any library URL of this book, requests one of its files, or sends any library action with its ids
- **THEN** they get "not found" and nothing changes

### Requirement: Research folders
The owner SHALL be able to create folders (1–80 characters, unique among siblings), nest them up to 5 levels, rename them, move documents between them, and delete a folder only when it is empty. Documents may also sit at the top level. A book SHALL have at most 200 folders.

#### Scenario: Nested folders
- **WHEN** the owner creates "places" and inside it "corumba"
- **THEN** the panel shows the tree places › corumba

#### Scenario: Delete a folder that is not empty
- **WHEN** the owner deletes a folder that holds a document or a folder
- **THEN** it is refused with a message to empty it first

#### Scenario: Duplicate name
- **WHEN** the owner creates a second "places" folder at the top level
- **THEN** a validation message is shown and no folder is created

### Requirement: Written research documents
The owner SHALL be able to create a research document with a title (1–200 characters) and a rich-text body of up to 300,000 characters, which may use, besides the Concept's formats, tables and links. A link SHALL point to an `http`, `https` or `mailto` address; any other link is refused. Saves SHALL be versioned like the Concept: a save from an older version is refused and the author is told to reload, keeping their text on screen. A book SHALL have at most 2,000 research documents.

#### Scenario: Write and reload
- **WHEN** the owner writes a document with a heading, a table of three rows and a link to an https page, then reloads
- **THEN** the heading, table and link are shown as written

#### Scenario: Unsafe link
- **WHEN** a save carries a link to `javascript:alert(1)` or `data:text/html,…`
- **THEN** the save is refused and the stored document is unchanged

#### Scenario: Stale save
- **WHEN** the document is saved in one tab and then saved again from an older tab
- **THEN** the second save is refused with "changed elsewhere, reload" and the first save is kept

### Requirement: Uploaded research files
The owner SHALL be able to upload a PDF (up to 25 MB) or an image (JPEG, PNG, WebP or GIF, up to 10 MB) as a research document, titled after the file's name until renamed. The page SHALL preview PDFs and images in place and offer a download.

#### Scenario: Upload a PDF
- **WHEN** the owner uploads `borba-garajo-8.pdf` (290 KB) into the folder "sources"
- **THEN** the document appears under sources with the PDF shown in the page

### Requirement: Upload checks
The type of an upload SHALL be decided from the file's content, not from its name or the browser's claim; anything that is not one of the allowed types (including SVG and HTML) SHALL be refused. Each author SHALL have a storage quota (default 1 GB across all their books); an upload that would exceed it SHALL be refused.

#### Scenario: Wrong type
- **WHEN** the owner uploads an SVG, an HTML file renamed to `.pdf`, or an executable renamed to `.jpg`
- **THEN** the upload is refused with a message naming the allowed types, and nothing is stored

#### Scenario: Too large or over quota
- **WHEN** the owner uploads a 30 MB PDF, or any file that would take them past their quota
- **THEN** the upload is refused with a message giving the limit, and nothing is stored

### Requirement: Uploaded files are private
A research file SHALL be served only to the owner of its book, through the app, with its stored type, `X-Content-Type-Options: nosniff`, and a download name made safe. Storage keys SHALL never be derived from user-supplied names, and files SHALL never be served from a public bucket URL.

#### Scenario: Owner opens a file
- **WHEN** the owner opens the file of a PDF document
- **THEN** the PDF is returned with type `application/pdf` and `nosniff`

#### Scenario: Others cannot
- **WHEN** a signed-out visitor or another author requests that file's URL
- **THEN** the visitor is sent to sign in, the other author gets "not found", and no file content is returned

### Requirement: Truth labels on documents
Every research document SHALL carry an optional truth label chosen from the book's truth-label list. A document whose label was later removed from the list SHALL keep it, shown as "no longer in the list", until the owner changes it.

#### Scenario: Label a document
- **WHEN** the owner sets DOCUMENTED on a document
- **THEN** the document shows a DOCUMENTED chip in the panel list and in its header

#### Scenario: Label removed from the book
- **WHEN** the book's labels no longer include RUMOUR and a document carries RUMOUR
- **THEN** the document still shows RUMOUR, marked as no longer in the list

### Requirement: Cited by
Each research document SHALL show a "Cited by" list of the chapters whose plan sources cite it. Until chapter plans exist (E05) the list SHALL say that no chapter cites the document yet.

#### Scenario: No plans yet
- **WHEN** the owner opens any document
- **THEN** "Cited by" says no chapter cites it yet

### Requirement: Deleting documents and folders removes files
Deleting a research document SHALL remove its file from storage. Deleting a book or an account SHALL remove every file of it. A periodic sweep SHALL remove stored files whose document no longer exists, and log how many it removed without logging names.

#### Scenario: Delete an uploaded document
- **WHEN** the owner deletes an uploaded PDF document
- **THEN** the document is gone and its file is no longer in storage

#### Scenario: Delete the book
- **WHEN** the owner deletes a book with uploaded files
- **THEN** none of its files remain in storage after the file purge runs

#### Scenario: Account deletion
- **WHEN** an author with uploaded files deletes their account
- **THEN** the account purge removes every one of their files

#### Scenario: Orphan sweep
- **WHEN** storage holds a file whose document row is gone
- **THEN** the next sweep removes it and logs the count
