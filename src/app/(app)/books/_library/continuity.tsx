import Link from "next/link";
import type { Actor } from "@/server/auth/actor";
import { getBibleIndex } from "@/server/library/characters";
import { listFacts, type FactView } from "@/server/library/continuity";
import { PARAGRAPH_ID_HINT } from "@/shared/id-scheme";
import { CATEGORY_LABELS, ContinuityCategory } from "@/shared/library";
import { ItemButton } from "../forms";
import { saveFactAction } from "../library-actions";
import { ActionForm } from "../library-forms";
import { libHref, LibraryShell, PanelHead, PanelNew } from "./shell";

const CATEGORIES = ContinuityCategory.options;
type Category = (typeof CATEGORIES)[number];
type People = { id: string; name: string }[];

function FactFields({
  fact,
  people,
  idPrefix,
}: {
  fact?: FactView;
  people: People;
  idPrefix: string;
}) {
  return (
    <>
      <div className="fields-row">
        <div className="field">
          <label htmlFor={`${idPrefix}-category`}>Category</label>
          <select
            id={`${idPrefix}-category`}
            name="category"
            defaultValue={fact?.category ?? "character"}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-character`}>Character</label>
          <select
            id={`${idPrefix}-character`}
            name="characterId"
            defaultValue={fact?.characterId ?? ""}
          >
            <option value="">(none)</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-text`}>Fact</label>
        <textarea
          id={`${idPrefix}-text`}
          name="text"
          required
          rows={4}
          maxLength={2000}
          defaultValue={fact?.text ?? ""}
        />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-refs`}>Paragraphs</label>
        <input
          id={`${idPrefix}-refs`}
          name="paragraphRefs"
          className="mono"
          aria-describedby={`${idPrefix}-refs-hint`}
          defaultValue={fact?.paragraphRefs.join(", ") ?? ""}
        />
        <p id={`${idPrefix}-refs-hint`} className="hint">
          Comma-separated. {PARAGRAPH_ID_HINT}
        </p>
      </div>
    </>
  );
}

export async function ContinuitySection({
  actor,
  bookId,
  sel,
  category,
  characterId,
}: {
  actor: Actor;
  bookId: string;
  sel?: string;
  category?: string;
  characterId?: string;
}) {
  const index = await getBibleIndex(actor, bookId);
  const people: People = index.entries.map((e) => ({ id: e.id, name: e.name }));
  // Unknown filter values are dropped rather than failing the page.
  const cat = CATEGORIES.includes(category as Category) ? (category as Category) : undefined;
  const who = people.some((p) => p.id === characterId) ? characterId : undefined;
  const facts = await listFacts(actor, bookId, { category: cat, characterId: who });
  const selected = facts.find((f) => f.id === sel);
  const href = (s?: string) =>
    libHref(bookId, "continuity", { sel: s, category: cat, character: who });
  const filtered = Boolean(cat || who);

  const panel = (
    <>
      {selected ? (
        <>
          <PanelHead title="Edit fact" id="fact-panel-title" />
          <ActionForm
            key={selected.id}
            action={saveFactAction}
            hidden={{ bookId, id: selected.id }}
            submit="Save fact"
            label="Edit fact"
          >
            <FactFields fact={selected} people={people} idPrefix="edit-fact" />
          </ActionForm>
          <div className="row">
            <ItemButton bookId={bookId} op="fact.remove" id={selected.id} label="Delete this fact">
              Delete fact
            </ItemButton>
            <Link href={href()} className="btn" scroll={false}>
              Done
            </Link>
          </div>
          <hr className="p-sep" />
        </>
      ) : null}
      <PanelHead title="Filter" id="fact-filter-title" />
      <form method="get" className="stack" aria-labelledby="fact-filter-title">
        <div className="field">
          <label htmlFor="filter-category">Category</label>
          <select id="filter-category" name="category" defaultValue={cat ?? ""}>
            <option value="">All</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-character">Character</label>
          <select id="filter-character" name="character" defaultValue={who ?? ""}>
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <button type="submit" className="btn">
            Filter
          </button>
          {filtered && (
            <Link href={libHref(bookId, "continuity")} className="btn" scroll={false}>
              Clear
            </Link>
          )}
        </div>
      </form>
      <hr className="p-sep" />
      <PanelNew title="New fact" open={facts.length === 0 && !filtered}>
        <ActionForm
          action={saveFactAction}
          hidden={{ bookId }}
          submit="Add fact"
          okText="Fact added."
          label="New fact"
        >
          <FactFields people={people} idPrefix="new-fact" />
        </ActionForm>
      </PanelNew>
    </>
  );

  const byCategory = CATEGORIES.map((c) => ({
    c,
    list: facts.filter((f) => f.category === c),
  })).filter((g) => g.list.length > 0);

  return (
    <LibraryShell bookId={bookId} section="continuity" panel={panel}>
      <div className="eyebrow">Library</div>
      <h1>Continuity</h1>
      <div className="meta">
        <span>
          {facts.length} {facts.length === 1 ? "fact" : "facts"}
          {filtered ? " shown" : ""}
        </span>
        {cat && <span className="chip">{CATEGORY_LABELS[cat]}</span>}
        {who && <span className="chip">{people.find((p) => p.id === who)?.name}</span>}
      </div>
      {facts.length === 0 && (
        <p className="notice" style={{ marginTop: 16 }}>
          {filtered
            ? "No facts match this filter."
            : "The facts your book has established (a scar, a date, a price) with the paragraphs that set them. Add the first one in the panel."}
        </p>
      )}
      {byCategory.map(({ c, list }) => (
        <section key={c} className="plan-sec" aria-labelledby={`cat-${c}`}>
          <header>
            <h2 id={`cat-${c}`}>
              {CATEGORY_LABELS[c]} <span className="count">{list.length}</span>
            </h2>
          </header>
          <ul className="plain-list cells">
            {list.map((f) => (
              <li
                key={f.id}
                className={f.id === selected?.id ? "cell sel" : "cell"}
                data-testid="fact"
              >
                <div className="c-head">
                  {f.paragraphRefs.map((r) => (
                    <span key={r} className="pid">
                      {r}
                    </span>
                  ))}
                  {f.characterName && <span className="chip">{f.characterName}</span>}
                </div>
                <Link
                  href={f.id === selected?.id ? href() : href(f.id)}
                  className="c-title c-text"
                  aria-current={f.id === selected?.id ? "true" : undefined}
                  scroll={false}
                >
                  {f.text}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </LibraryShell>
  );
}
