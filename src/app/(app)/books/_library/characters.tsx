import Link from "next/link";
import { AutosaveDoc } from "@/client/autosave-doc";
import type { Actor } from "@/server/auth/actor";
import { getOutline } from "@/server/books/structure";
import {
  getBibleIndex,
  getBibleIntro,
  getEntry,
  getGroup,
  type EntryListItem,
  type EntryView,
} from "@/server/library/characters";
import { listFacts } from "@/server/library/continuity";
import { listVoices } from "@/server/voices/voices";
import { SPEECH_VOICE_TYPES, VOICE_CODE_HINT } from "@/shared/id-scheme";
import { CATEGORY_LABELS } from "@/shared/library";
import { ItemButton, MoveButtons } from "../forms";
import {
  saveBibleIntroAction,
  saveEntryAction,
  saveEntryBodyAction,
  saveGroupAction,
} from "../library-actions";
import { ActionForm, RichField } from "../library-forms";
import { stylesHref } from "../_styles/shell";
import { libHref, LibraryShell, PanelHead, PanelNew, plural } from "./shell";

const KIND_LABEL = { character: "Character", group: "Group", note: "Note" } as const;

type Groups = { id: string; title: string }[];

function GroupSelect({ groups, value, id }: { groups: Groups; value: string; id: string }) {
  return (
    <select id={id} name="groupId" defaultValue={value}>
      <option value="">(no group)</option>
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          {g.title}
        </option>
      ))}
    </select>
  );
}

function KindSelect({ value, id }: { value: string; id: string }) {
  return (
    <select id={id} name="kind" defaultValue={value}>
      {Object.entries(KIND_LABEL).map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </select>
  );
}

export async function CharactersSection({
  actor,
  bookId,
  sel,
}: {
  actor: Actor;
  bookId: string;
  sel?: string;
}) {
  const index = await getBibleIndex(actor, bookId);
  const href = (s?: string) => libHref(bookId, "characters", { sel: s });
  const selGroupItem = sel?.startsWith("group:")
    ? index.groups.find((g) => `group:${g.id}` === sel)
    : undefined;
  const selEntryItem = index.entries.find((e) => e.id === sel);

  const entryLinks = (entries: EntryListItem[]) => (
    <ul className="p-tree">
      {entries.map((e) => (
        <li key={e.id}>
          <Link
            href={href(e.id)}
            aria-current={e.id === selEntryItem?.id ? "true" : undefined}
            scroll={false}
          >
            <span className="p-title">{e.name}</span>
            {e.kind !== "character" && <span className="chip">{KIND_LABEL[e.kind]}</span>}
            {e.speechVoiceCode && <span className="pid">{e.speechVoiceCode}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
  const ungrouped = index.entries.filter((e) => e.groupId === null);
  const empty = index.entries.length === 0 && index.groups.length === 0;
  const here = selGroupItem?.id ?? selEntryItem?.groupId ?? "";

  const panel = (
    <>
      <PanelHead
        title="Character Bible"
        id="bible-panel-title"
        extra={<span className="pid">{index.entries.length}</span>}
      />
      <nav aria-labelledby="bible-panel-title" className="p-nav">
        <Link href={href()} aria-current={!sel ? "true" : undefined} scroll={false}>
          Introduction
        </Link>
        {index.groups.map((g) => (
          <div key={g.id} className="p-group">
            <Link
              href={href(`group:${g.id}`)}
              className="p-folder p-group-title"
              aria-current={selGroupItem?.id === g.id ? "true" : undefined}
              scroll={false}
            >
              {g.title}
            </Link>
            {entryLinks(index.entries.filter((e) => e.groupId === g.id))}
          </div>
        ))}
        {ungrouped.length > 0 && (
          <div className="p-group">
            {index.groups.length > 0 && (
              <span className="p-folder p-group-title muted">No group</span>
            )}
            {entryLinks(ungrouped)}
          </div>
        )}
        {empty && <p className="p-empty">No entries yet.</p>}
      </nav>
      <hr className="p-sep" />
      <PanelNew title="New entry" open={empty}>
        <ActionForm
          action={saveEntryAction}
          hidden={{ bookId }}
          submit="Create entry"
          label="New entry"
        >
          <div className="field">
            <label htmlFor="new-entry-name">Name</label>
            <input id="new-entry-name" name="name" required maxLength={120} />
          </div>
          <div className="fields-row">
            <div className="field">
              <label htmlFor="new-entry-kind">Kind</label>
              <KindSelect id="new-entry-kind" value="character" />
            </div>
            <div className="field">
              <label htmlFor="new-entry-group">Group</label>
              <GroupSelect id="new-entry-group" groups={index.groups} value={here} />
            </div>
          </div>
        </ActionForm>
      </PanelNew>
      <PanelNew title="New group">
        <ActionForm
          action={saveGroupAction}
          hidden={{ bookId }}
          submit="Create group"
          label="New group"
        >
          <div className="field">
            <label htmlFor="new-group-title">Title</label>
            <input id="new-group-title" name="title" required maxLength={120} />
          </div>
        </ActionForm>
      </PanelNew>
    </>
  );

  let main;
  if (selEntryItem) {
    const [entry, outline, facts, voices] = await Promise.all([
      getEntry(actor, bookId, selEntryItem.id),
      getOutline(actor, bookId),
      listFacts(actor, bookId, { characterId: selEntryItem.id }),
      listVoices(actor, bookId),
    ]);
    const siblings = index.entries.filter((e) => e.groupId === entry.groupId);
    const pos = siblings.findIndex((e) => e.id === entry.id);
    const chapters = [...outline.parts.flatMap((p) => p.chapters), ...outline.unparted];
    main = (
      <EntryMain
        bookId={bookId}
        entry={entry}
        groups={index.groups}
        chapters={chapters.map((c) => ({ id: c.id, code: c.code }))}
        facts={facts}
        voices={voices.map((v) => ({
          id: v.id,
          code: v.code,
          speech: SPEECH_VOICE_TYPES.includes(v.type),
        }))}
        first={pos === 0}
        last={pos === siblings.length - 1}
        backHref={href()}
      />
    );
  } else if (selGroupItem) {
    const group = await getGroup(actor, bookId, selGroupItem.id);
    const pos = index.groups.findIndex((g) => g.id === group.id);
    const count = index.entries.filter((e) => e.groupId === group.id).length;
    main = (
      <>
        <div className="eyebrow">Character Bible · group</div>
        <h1>{group.title}</h1>
        <div className="meta">
          <span>{plural(count, "entry", "entries")}</span>
        </div>
        <div className="card" style={{ marginTop: 16 }}>
          <ActionForm
            key={group.id}
            action={saveGroupAction}
            hidden={{ bookId, id: group.id }}
            submit="Save group"
            label="Group"
          >
            <div className="field">
              <label htmlFor="group-title">Title</label>
              <input
                id="group-title"
                name="title"
                required
                maxLength={120}
                defaultValue={group.title}
              />
            </div>
            <RichField name="intro" label="Introduction" initial={group.intro} />
          </ActionForm>
        </div>
        <div className="row c-tools" style={{ marginTop: 16 }}>
          <MoveButtons
            bookId={bookId}
            kind="group"
            id={group.id}
            name={`group ${group.title}`}
            first={pos === 0}
            last={pos === index.groups.length - 1}
          />
          <ItemButton
            bookId={bookId}
            op="group.remove"
            id={group.id}
            label={`Delete group ${group.title}`}
          >
            Delete group
          </ItemButton>
        </div>
        <p className="hint">Deleting a group keeps its entries; they move to No group.</p>
      </>
    );
  } else {
    const intro = await getBibleIntro(actor, bookId);
    main = (
      <>
        <div className="eyebrow">Library</div>
        <h1>Character Bible</h1>
        <div className="meta">
          <span>{plural(index.entries.length, "entry", "entries")}</span>
          <span>{plural(index.groups.length, "group")}</span>
        </div>
        <p className="hint" style={{ marginTop: 12 }}>
          The introduction: how the book handles its people, its names and its voices.
        </p>
        <div className="doc">
          <AutosaveDoc
            docKey={`bible:${bookId}`}
            initial={intro.body}
            version={intro.version}
            save={saveBibleIntroAction.bind(null, bookId)}
            label="Character Bible introduction"
            nodes="library"
            idPrefix="bible-intro"
          />
        </div>
      </>
    );
  }

  return (
    <LibraryShell bookId={bookId} section="characters" panel={panel}>
      {main}
    </LibraryShell>
  );
}

function EntryMain({
  bookId,
  entry,
  groups,
  chapters,
  facts,
  voices,
  first,
  last,
  backHref,
}: {
  bookId: string;
  entry: EntryView;
  voices: { id: string; code: string; speech: boolean }[];
  groups: Groups;
  chapters: { id: string; code: string }[];
  facts: Awaited<ReturnType<typeof listFacts>>;
  first: boolean;
  last: boolean;
  backHref: string;
}) {
  const group = groups.find((g) => g.id === entry.groupId);
  const pointed = new Set(entry.chapters.map((c) => c.id));
  const removed = entry.chapters.filter((c) => c.removed);
  const linked = voices.find((v) => v.code === entry.speechVoiceCode);
  return (
    <>
      <div className="eyebrow">Character Bible{group ? ` · ${group.title}` : ""}</div>
      <h1>{entry.name}</h1>
      <div className="meta">
        <span className="chip">{KIND_LABEL[entry.kind]}</span>
        {entry.speechVoiceCode &&
          (linked ? (
            <Link
              className="pid"
              href={stylesHref(bookId, "voices", { sel: linked.id })}
              data-testid="speech-voice-link"
            >
              {entry.speechVoiceCode}
            </Link>
          ) : (
            <>
              <span className="pid">{entry.speechVoiceCode}</span>
              <span className="chip warn">no voice yet</span>
            </>
          ))}
        {entry.chapters.map((c) => (
          <span key={c.id} className={c.removed ? "pid removed" : "pid"}>
            {c.code}
            {c.removed ? " (removed)" : ""}
          </span>
        ))}
      </div>

      <details className="card" style={{ marginTop: 16 }}>
        <summary>Name, kind, stages, voice and chapters</summary>
        <ActionForm
          key={entry.id}
          action={saveEntryAction}
          hidden={{ bookId, id: entry.id }}
          submit="Save"
          label="Entry details"
        >
          <div className="field">
            <label htmlFor="entry-name">Name</label>
            <input id="entry-name" name="name" required maxLength={120} defaultValue={entry.name} />
          </div>
          <div className="fields-row">
            <div className="field">
              <label htmlFor="entry-kind">Kind</label>
              <KindSelect id="entry-kind" value={entry.kind} />
            </div>
            <div className="field">
              <label htmlFor="entry-group">Group</label>
              <GroupSelect id="entry-group" groups={groups} value={entry.groupId ?? ""} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="entry-stages">Names by stage</label>
            <textarea
              id="entry-stages"
              name="stageNames"
              rows={3}
              aria-describedby="entry-stages-hint"
              defaultValue={entry.stageNames.map((s) => `${s.stage}: ${s.name}`).join("\n")}
            />
            <p id="entry-stages-hint" className="hint">
              One per line, as Stage: Name (for example “Childhood: Lulu”).
            </p>
          </div>
          <div className="field">
            <label htmlFor="entry-voice">Speech voice code</label>
            <input
              id="entry-voice"
              name="speechVoiceCode"
              className="mono"
              maxLength={60}
              aria-describedby="entry-voice-hint"
              list="speech-voices"
              defaultValue={entry.speechVoiceCode ?? ""}
            />
            <datalist id="speech-voices">
              {voices
                .filter((v) => v.speech)
                .map((v) => (
                  <option key={v.id} value={v.code} />
                ))}
            </datalist>
            <p id="entry-voice-hint" className="hint">
              {VOICE_CODE_HINT}. Pick one of the book&apos;s speech voices, or a code for a voice
              you will create in Writing styles.
            </p>
          </div>
          <fieldset className="field">
            <legend>Chapters</legend>
            {chapters.length === 0 && removed.length === 0 ? (
              <p className="hint">This book has no chapters yet.</p>
            ) : (
              <div className="checks">
                {chapters.map((c) => (
                  <label key={c.id} className="mono">
                    <input
                      type="checkbox"
                      name="chapterIds"
                      value={c.id}
                      defaultChecked={pointed.has(c.id)}
                    />{" "}
                    {c.code}
                  </label>
                ))}
                {removed.map((c) => (
                  <label key={c.id} className="mono muted">
                    <input type="checkbox" name="chapterIds" value={c.id} defaultChecked /> {c.code}{" "}
                    (removed)
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        </ActionForm>
      </details>

      <div className="doc" style={{ marginTop: 16 }}>
        <AutosaveDoc
          key={entry.id}
          docKey={`character:${entry.id}`}
          initial={entry.body}
          version={entry.version}
          save={saveEntryBodyAction.bind(null, bookId, entry.id)}
          label={entry.name}
          nodes="library"
          idPrefix="entry-body"
        />
      </div>

      <section className="plan-sec" aria-labelledby="entry-facts">
        <header>
          <h2 id="entry-facts">
            Continuity <span className="count">{facts.length}</span>
          </h2>
          <span className="sec-tools">
            <Link
              className="btn"
              href={libHref(bookId, "continuity", { character: entry.id })}
              scroll={false}
            >
              Open in Continuity
            </Link>
          </span>
        </header>
        {facts.length === 0 ? (
          <p className="p-empty">No continuity facts about {entry.name} yet.</p>
        ) : (
          <ul className="plain-list cells">
            {facts.map((f) => (
              <li key={f.id} className="cell">
                <div className="c-head">
                  <span className="chip">{CATEGORY_LABELS[f.category]}</span>
                  {f.paragraphRefs.map((r) => (
                    <span key={r} className="pid">
                      {r}
                    </span>
                  ))}
                </div>
                <p className="c-text">{f.text}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="row c-tools" style={{ marginTop: 24 }}>
        <MoveButtons
          bookId={bookId}
          kind="entry"
          id={entry.id}
          name={entry.name}
          first={first}
          last={last}
        />
        <ItemButton bookId={bookId} op="entry.remove" id={entry.id} label={`Delete ${entry.name}`}>
          Delete entry
        </ItemButton>
        <Link href={backHref} className="btn" scroll={false}>
          Done
        </Link>
      </div>
    </>
  );
}
