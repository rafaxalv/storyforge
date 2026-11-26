import Link from "next/link";
import type { Actor } from "@/server/auth/actor";
import { listLexicon, type LexiconRow } from "@/server/library/lexicon";
import { SLUG_KEY, SLUG_KEY_HINT } from "@/shared/id-scheme";
import { NOTE_MAX, TERM_MAX } from "@/shared/library";
import { ItemButton } from "../forms";
import { saveLexiconAction } from "../library-actions";
import { ActionForm, WordAndKey } from "../library-forms";
import { libHref, LibraryShell, PanelHead, plural } from "./shell";

type Lang = { code: string; name: string };

function EntryFields({ e, languages }: { e?: LexiconRow; languages: Lang[] }) {
  return (
    <>
      <WordAndKey
        word={e?.word ?? ""}
        keyValue={e?.key ?? ""}
        wordLabel="Word or saying"
        keyHint={SLUG_KEY_HINT}
        keyPattern={SLUG_KEY.source}
      />
      <div className="fields-row">
        <div className="field">
          <label htmlFor="lex-kind">Kind</label>
          <select id="lex-kind" name="kind" defaultValue={e?.kind ?? "word"}>
            <option value="word">Word</option>
            <option value="saying">Saying</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="lex-origin">Origin language</label>
          <input
            id="lex-origin"
            name="originLanguage"
            maxLength={60}
            defaultValue={e?.originLanguage ?? ""}
          />
        </div>
      </div>
      {languages.map((l) => (
        <fieldset key={l.code} className="stack">
          <legend>
            <span className="pid">{l.code}</span> {l.name}
          </legend>
          <div className="field">
            <label htmlFor={`lex-term-${l.code}`}>Term in {l.name}</label>
            <input
              id={`lex-term-${l.code}`}
              name={`term.${l.code}`}
              maxLength={TERM_MAX}
              lang={l.code.toLowerCase()}
              defaultValue={e?.terms[l.code] ?? ""}
            />
          </div>
          <div className="field">
            <label htmlFor={`lex-note-${l.code}`}>Note in {l.name}</label>
            <textarea
              id={`lex-note-${l.code}`}
              name={`note.${l.code}`}
              rows={3}
              maxLength={NOTE_MAX}
              lang={l.code.toLowerCase()}
              defaultValue={e?.notes[l.code] ?? ""}
            />
          </div>
        </fieldset>
      ))}
      <div className="field">
        <label htmlFor="lex-used">Used by</label>
        <input id="lex-used" name="usedBy" maxLength={500} defaultValue={e?.usedBy ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="lex-source">Source</label>
        <input id="lex-source" name="source" maxLength={500} defaultValue={e?.source ?? ""} />
      </div>
    </>
  );
}

export async function LexiconSection({
  actor,
  bookId,
  sel,
  q,
  languages,
}: {
  actor: Actor;
  bookId: string;
  sel?: string;
  q?: string;
  languages: Lang[];
}) {
  const search = (q ?? "").slice(0, 100);
  const rows = await listLexicon(actor, bookId, search);
  const href = (s?: string) => libHref(bookId, "lexicon", { sel: s, q: search || undefined });
  // The selected entry may be outside the search; look it up in the full list then.
  const selected =
    rows.find((r) => r.id === sel) ??
    (sel && search ? (await listLexicon(actor, bookId)).find((r) => r.id === sel) : undefined);
  const words = rows.filter((r) => r.kind === "word");
  const sayings = rows.filter((r) => r.kind === "saying");

  const panel = (
    <>
      <PanelHead title="Search" id="lex-search-title" />
      <form method="get" className="row" role="search" aria-labelledby="lex-search-title">
        <input
          name="q"
          type="search"
          defaultValue={search}
          maxLength={100}
          aria-label="Search keys and words"
          placeholder="Key or word"
        />
        <button type="submit" className="btn">
          Search
        </button>
      </form>
      <hr className="p-sep" />
      <PanelHead
        title={selected ? "Edit entry" : "New entry"}
        id="lex-entry-title"
        extra={selected && <span className="pid">{selected.key}</span>}
      />
      <ActionForm
        key={selected?.id ?? "new"}
        action={saveLexiconAction}
        hidden={selected ? { bookId, id: selected.id } : { bookId }}
        submit={selected ? "Save entry" : "Add entry"}
        label={selected ? "Edit entry" : "New entry"}
      >
        <EntryFields e={selected} languages={languages} />
      </ActionForm>
      {selected && (
        <div className="row">
          <ItemButton
            bookId={bookId}
            op="lexicon.remove"
            id={selected.id}
            label={`Delete ${selected.key}`}
          >
            Delete entry
          </ItemButton>
          <Link href={href()} className="btn" scroll={false}>
            Done
          </Link>
        </div>
      )}
    </>
  );

  const table = (list: LexiconRow[], caption: string) => (
    <div className="table-wrap">
      <table className="lib-table" data-testid={`lexicon-${caption.toLowerCase()}`}>
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Key</th>
            <th scope="col">{caption === "Sayings" ? "Saying" : "Word"}</th>
            {languages.map((l) => (
              <th key={l.code} scope="col">
                Note <span className="pid">{l.code}</span>
              </th>
            ))}
            <th scope="col">Used by</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} aria-selected={r.id === selected?.id}>
              <th scope="row">
                <Link
                  href={r.id === selected?.id ? href() : href(r.id)}
                  scroll={false}
                  className="mono"
                >
                  {r.key}
                </Link>
              </th>
              <td>
                {r.word}
                {r.originLanguage && <span className="muted small"> ({r.originLanguage})</span>}
              </td>
              {languages.map((l) => (
                <td key={l.code} lang={l.code.toLowerCase()}>
                  {r.terms[l.code] && <strong>{r.terms[l.code]}. </strong>}
                  {r.notes[l.code] ?? <span className="muted">—</span>}
                </td>
              ))}
              <td>{r.usedBy}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <LibraryShell bookId={bookId} section="lexicon" panel={panel}>
      <div className="eyebrow">Library</div>
      <h1>Lexicon</h1>
      <div className="meta">
        <span>{plural(words.length, "word")}</span>
        <span>{plural(sayings.length, "saying")}</span>
        {search && (
          <span>
            matching <span className="mono">“{search}”</span>{" "}
            <Link href={libHref(bookId, "lexicon")}>Clear</Link>
          </span>
        )}
      </div>
      {rows.length === 0 && (
        <p className="notice" style={{ marginTop: 16 }}>
          {search
            ? "No entry matches this search."
            : "The book's own words and sayings, each with a note per language. Add the first one in the panel."}
        </p>
      )}
      {words.length > 0 && (
        <section className="plan-sec" aria-labelledby="lex-words">
          <header>
            <h2 id="lex-words">
              Words <span className="count">{words.length}</span>
            </h2>
          </header>
          {table(words, "Words")}
        </section>
      )}
      {sayings.length > 0 && (
        <section className="plan-sec" aria-labelledby="lex-sayings">
          <header>
            <h2 id="lex-sayings">
              Sayings <span className="count">{sayings.length}</span>
            </h2>
          </header>
          {table(sayings, "Sayings")}
        </section>
      )}
    </LibraryShell>
  );
}
