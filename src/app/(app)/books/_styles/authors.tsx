import Link from "next/link";
import type { Actor } from "@/server/auth/actor";
import { getAuthor, listAuthors, type AuthorRow } from "@/server/voices/author-library";
import { ActionForm } from "../library-forms";
import { deleteAuthorAction, saveAuthorAction } from "../voice-actions";
import { OpButton } from "./forms";
import { DIMENSIONS } from "@/shared/framework";
import { PanelHead } from "../_library/shell";
import { StylesShell, stylesHref } from "./shell";
import { groupsOf } from "./voice-parts";

const TAG_FIELDS = [
  { key: "person", label: "Person" },
  { key: "addressedTo", label: "Addressed to" },
  { key: "form", label: "Form" },
  { key: "literacy", label: "Literacy of voices" },
] as const;

export async function AuthorsSection({
  actor,
  bookId,
  sel,
}: {
  actor: Actor;
  bookId: string;
  sel?: string;
}) {
  const authors = await listAuthors(actor, bookId);
  const selected = authors.find((a) => a.id === sel);
  const entry = selected ? await getAuthor(actor, bookId, selected.id) : null;
  const creating = sel === "new" || (!entry && authors.length === 0);
  const href = (s?: string) => stylesHref(bookId, "authors", { sel: s });

  const panel = (
    <>
      <PanelHead
        title="Author Library"
        id="authors-panel-title"
        extra={<span className="pid">{authors.length}</span>}
      />
      <nav aria-labelledby="authors-panel-title" className="vl-list">
        {authors.map((a) => (
          <Link
            key={a.id}
            href={href(a.id)}
            aria-current={a.id === entry?.id ? "true" : undefined}
            scroll={false}
          >
            <span className="vname strong">{a.name}</span>
            <span className="vsub">
              {a.work ? `${a.work} · ` : ""}
              {a.scored} of {DIMENSIONS.length} scores
            </span>
          </Link>
        ))}
        {authors.length === 0 && <p className="p-empty">No reference authors yet.</p>}
      </nav>
      <p>
        <Link className="btn" href={href("new")} scroll={false}>
          New author
        </Link>
      </p>
    </>
  );

  let main;
  if (entry || creating) {
    main = <AuthorForm bookId={bookId} entry={entry} />;
  } else {
    main = (
      <>
        <div className="eyebrow">Writing styles</div>
        <h1>Author Library</h1>
        <p className="hint" style={{ marginTop: 12 }}>
          The reference authors this book&apos;s voices are built from, each scored on the 31
          dimensions with a reason, and a portrait. Select one in the panel.
        </p>
      </>
    );
  }
  return (
    <StylesShell bookId={bookId} section="authors" panel={panel}>
      {main}
    </StylesShell>
  );
}

function AuthorForm({ bookId, entry }: { bookId: string; entry: AuthorRow | null }) {
  return (
    <>
      <div className="eyebrow">Author Library</div>
      <h1>{entry?.name ?? "New reference author"}</h1>
      <ActionForm
        key={entry?.id ?? "new"}
        action={saveAuthorAction}
        hidden={entry ? { bookId, id: entry.id } : { bookId }}
        submit={entry ? "Save author" : "Add author"}
        label="Reference author"
      >
        <div className="fields-row">
          <div className="field">
            <label htmlFor="author-name">Name</label>
            <input
              id="author-name"
              name="name"
              required
              maxLength={120}
              defaultValue={entry?.name}
            />
          </div>
          <div className="field">
            <label htmlFor="author-work">Work</label>
            <input id="author-work" name="work" maxLength={200} defaultValue={entry?.work} />
          </div>
        </div>
        <div className="v-tags">
          {TAG_FIELDS.map((t) => (
            <div className="field" key={t.key}>
              <label htmlFor={`author-${t.key}`}>{t.label}</label>
              <input
                id={`author-${t.key}`}
                name={`tags.${t.key}`}
                maxLength={200}
                defaultValue={entry?.tags[t.key]}
              />
            </div>
          ))}
        </div>
        <div className="field">
          <label htmlFor="author-portrait">Portrait</label>
          <textarea
            id="author-portrait"
            name="portrait"
            rows={4}
            maxLength={4000}
            placeholder="Style, what to read, what it suits"
            defaultValue={entry?.portrait}
          />
        </div>
        <div className="field">
          <label htmlFor="author-source">Source</label>
          <input id="author-source" name="source" maxLength={500} defaultValue={entry?.source} />
        </div>
        {groupsOf().map((g) => (
          <fieldset key={g.group} className="v-scores">
            <legend>
              {g.group}. {g.name}
            </legend>
            {g.dims.map((d) => {
              const s = entry?.scores[d.number - 1] ?? null;
              return (
                <div className="score-row" key={d.number}>
                  <label htmlFor={`score-${d.number}`} title={`${d.low} ↔ ${d.high}`}>
                    {d.number}. {d.name}
                  </label>
                  <select
                    id={`score-${d.number}`}
                    name={`score.${d.number}`}
                    defaultValue={s ? String(s.score) : ""}
                  >
                    <option value="">—</option>
                    {[1, 2, 3, 4, 5].map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label={`${d.name}: reason`}
                    name={`reason.${d.number}`}
                    maxLength={300}
                    placeholder="Why"
                    defaultValue={s?.reason}
                  />
                </div>
              );
            })}
          </fieldset>
        ))}
      </ActionForm>
      {entry && (
        <>
          <hr className="p-sep" />
          <OpButton
            action={deleteAuthorAction}
            hidden={{ bookId, id: entry.id }}
            label={`Delete ${entry.name}`}
            confirm={`Delete ${entry.name} from the Author Library? Voices keep the name and weight.`}
          >
            Delete author
          </OpButton>
        </>
      )}
    </>
  );
}
