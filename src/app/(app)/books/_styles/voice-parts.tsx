import { DIMENSIONS, GROUPS, LANGUAGE_SENSITIVE, type DimensionGroup } from "@/shared/framework";
import { TEXTURE_MEASURES, textureMeasure } from "@/shared/texture-measures";
import {
  formatDim,
  sortTargets,
  weightsTotal,
  type Layer,
  type Reference,
  type Rule,
  type TextureTarget,
} from "@/shared/voice";
import type { HistoryItem } from "@/server/voices/versions";
import type { ListPath } from "@/server/voices/voices";
import { ActionForm } from "../library-forms";
import { voiceListAction, voiceTextAction } from "../voice-actions";
import { OpButton } from "./forms";

/** What every voice form posts: which voice, at which version. */
export interface VoiceRef {
  bookId: string;
  voiceId: string;
  version: number;
}

const base = (v: VoiceRef) => ({ bookId: v.bookId, id: v.voiceId, version: String(v.version) });

/** One free text of the voice or of a layer, saved with its own button. */
export function TextForm({
  v,
  field,
  lang,
  label,
  value,
  rows = 4,
  max = 4_000,
  hint,
}: {
  v: VoiceRef;
  field: string;
  lang?: string;
  label: string;
  value: string;
  rows?: number;
  max?: number;
  hint?: string;
}) {
  const id = `text-${lang ?? "voice"}-${field}`;
  return (
    <ActionForm
      action={voiceTextAction}
      hidden={{ ...base(v), field, lang: lang ?? "" }}
      submit="Save"
      submitClass="btn"
      label={label}
    >
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <textarea id={id} name="value" rows={rows} maxLength={max} defaultValue={value} />
        {hint && <p className="hint">{hint}</p>}
      </div>
    </ActionForm>
  );
}

/** Up, down and remove for item `index` of a list. */
function ItemOps({
  v,
  list,
  lang,
  index,
  count,
  name,
}: {
  v: VoiceRef;
  list: ListPath;
  lang?: string;
  index: number;
  count: number;
  name: string;
}) {
  const hidden = (op: string) => ({ ...base(v), list, lang: lang ?? "", op, index: String(index) });
  return (
    <div className="row c-tools">
      <OpButton
        action={voiceListAction}
        hidden={hidden("up")}
        label={`Move ${name} up`}
        disabled={index === 0}
      >
        ↑
      </OpButton>
      <OpButton
        action={voiceListAction}
        hidden={hidden("down")}
        label={`Move ${name} down`}
        disabled={index === count - 1}
      >
        ↓
      </OpButton>
      <OpButton action={voiceListAction} hidden={hidden("remove")} label={`Remove ${name}`}>
        Remove
      </OpButton>
    </div>
  );
}

function RuleFields({ rule, idp }: { rule?: Rule; idp: string }) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${idp}-title`}>Rule</label>
        <input
          id={`${idp}-title`}
          name="title"
          required
          maxLength={200}
          defaultValue={rule?.title}
        />
      </div>
      <div className="field">
        <label htmlFor={`${idp}-why`}>Why</label>
        <textarea id={`${idp}-why`} name="why" rows={2} maxLength={2000} defaultValue={rule?.why} />
      </div>
      <div className="fields-row">
        <div className="field">
          <label htmlFor={`${idp}-do`}>Do</label>
          <textarea id={`${idp}-do`} name="do" rows={2} maxLength={2000} defaultValue={rule?.do} />
        </div>
        <div className="field">
          <label htmlFor={`${idp}-dont`}>Don&apos;t</label>
          <textarea
            id={`${idp}-dont`}
            name="dont"
            rows={2}
            maxLength={2000}
            defaultValue={rule?.dont}
          />
        </div>
      </div>
    </>
  );
}

/** One rule set: numbered rules with why / do / don't, edit, reorder, remove, add. */
export function RuleSet({
  v,
  list,
  label,
  rules,
}: {
  v: VoiceRef;
  list: ListPath;
  label: string;
  rules: Rule[];
}) {
  const slug = list.replace(".", "-");
  return (
    <section className="v-sec" aria-labelledby={`${slug}-h`}>
      <h2 id={`${slug}-h`}>
        {label} <span className="count">{rules.length}</span>
      </h2>
      {rules.length === 0 && <p className="hint">No rules yet.</p>}
      <ol className="v-rules">
        {rules.map((r, i) => (
          <li key={`${i}:${r.title}`} className="card">
            <div className="v-rule-title">
              <span className="pid">{i + 1}</span> <strong>{r.title}</strong>
            </div>
            {r.why && <p className="c-text">{r.why}</p>}
            {r.do && (
              <p className="c-text">
                <span className="v-label">Do</span> {r.do}
              </p>
            )}
            {r.dont && (
              <p className="c-text">
                <span className="v-label">Don&apos;t</span> {r.dont}
              </p>
            )}
            <details>
              <summary>Edit</summary>
              <ActionForm
                key={JSON.stringify(r)}
                action={voiceListAction}
                hidden={{ ...base(v), list, op: "update", index: String(i) }}
                submit="Save rule"
                label={`Edit rule ${i + 1}`}
              >
                <RuleFields rule={r} idp={`${slug}-${i}`} />
              </ActionForm>
            </details>
            <ItemOps v={v} list={list} index={i} count={rules.length} name={`rule ${i + 1}`} />
          </li>
        ))}
      </ol>
      <details className="p-new">
        <summary>Add a rule</summary>
        <ActionForm
          action={voiceListAction}
          hidden={{ ...base(v), list, op: "add" }}
          submit="Add rule"
          label={`Add to ${label}`}
          resetOnOk
        >
          <RuleFields idp={`${slug}-new`} />
        </ActionForm>
      </details>
    </section>
  );
}

function RefFields({
  item: r,
  idp,
  authors,
}: {
  item?: Reference;
  idp: string;
  authors: { id: string; name: string }[];
}) {
  return (
    <>
      <div className="fields-row">
        <div className="field">
          <label htmlFor={`${idp}-name`}>Name</label>
          <input id={`${idp}-name`} name="name" required maxLength={120} defaultValue={r?.name} />
        </div>
        <div className="field narrow-field">
          <label htmlFor={`${idp}-weight`}>Weight %</label>
          <input
            id={`${idp}-weight`}
            name="weight"
            type="number"
            required
            min={1}
            max={100}
            step={1}
            defaultValue={r?.weight}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor={`${idp}-author`}>Author Library entry</label>
        <select id={`${idp}-author`} name="authorId" defaultValue={r?.authorId ?? ""}>
          <option value="">(not linked)</option>
          {authors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${idp}-why`}>Why</label>
        <textarea id={`${idp}-why`} name="why" rows={2} maxLength={1000} defaultValue={r?.why} />
      </div>
    </>
  );
}

/** Reference authors with weights (core references, the texture blend, a layer's references). */
export function RefList({
  v,
  list,
  lang,
  label,
  refs,
  authors,
}: {
  v: VoiceRef;
  list: ListPath;
  lang?: string;
  label: string;
  refs: Reference[];
  authors: { id: string; name: string }[];
}) {
  const total = weightsTotal(refs);
  const slug = `${lang ?? "voice"}-${list.replace(".", "-")}`;
  const known = new Set(authors.map((a) => a.id));
  return (
    <section className="v-sec" aria-labelledby={`${slug}-h`}>
      <h2 id={`${slug}-h`}>{label}</h2>
      {refs.length === 0 ? (
        <p className="hint">None yet.</p>
      ) : (
        <>
          <ul className="v-refs">
            {refs.map((r, i) => (
              <li key={`${i}:${r.name}`}>
                <div className="row">
                  <strong>{r.name}</strong>
                  <span className="pid">{r.weight}%</span>
                  {r.authorId && known.has(r.authorId) && (
                    <span className="chip">Author Library</span>
                  )}
                </div>
                {r.why && <p className="c-text">{r.why}</p>}
                <details>
                  <summary>Edit</summary>
                  <ActionForm
                    key={JSON.stringify(r)}
                    action={voiceListAction}
                    hidden={{ ...base(v), list, lang: lang ?? "", op: "update", index: String(i) }}
                    submit="Save"
                    label={`Edit ${r.name}`}
                  >
                    <RefFields item={r} idp={`${slug}-${i}`} authors={authors} />
                  </ActionForm>
                </details>
                <ItemOps
                  v={v}
                  list={list}
                  lang={lang}
                  index={i}
                  count={refs.length}
                  name={r.name}
                />
              </li>
            ))}
          </ul>
          <p className={total === 100 ? "hint" : "hint warn-text"} data-testid={`${slug}-total`}>
            Total {total} %{total !== 100 ? " — the weights do not add up to 100" : ""}
          </p>
        </>
      )}
      <details className="p-new">
        <summary>Add</summary>
        <ActionForm
          action={voiceListAction}
          hidden={{ ...base(v), list, lang: lang ?? "", op: "add" }}
          submit="Add"
          label={`Add to ${label}`}
          resetOnOk
        >
          <RefFields idp={`${slug}-new`} authors={authors} />
        </ActionForm>
      </details>
    </section>
  );
}

/** A list of short texts (pattern caps, writer guidance, language rules). */
export function StringList({
  v,
  list,
  lang,
  label,
  items,
  max,
  what,
}: {
  v: VoiceRef;
  list: ListPath;
  lang?: string;
  label: string;
  items: string[];
  max: number;
  what: string;
}) {
  const slug = `${lang ?? "voice"}-${list.replace(".", "-")}`;
  return (
    <section className="v-sec" aria-labelledby={`${slug}-h`}>
      <h2 id={`${slug}-h`}>
        {label} <span className="count">{items.length}</span>
      </h2>
      {items.length === 0 && <p className="hint">None yet.</p>}
      <ol className="v-list">
        {items.map((t, i) => (
          <li key={`${i}:${t}`}>
            <span className="c-text">{t}</span>
            <ItemOps
              v={v}
              list={list}
              lang={lang}
              index={i}
              count={items.length}
              name={`${what} ${i + 1}`}
            />
          </li>
        ))}
      </ol>
      <ActionForm
        action={voiceListAction}
        hidden={{ ...base(v), list, lang: lang ?? "", op: "add" }}
        submit="Add"
        submitClass="btn"
        label={`Add to ${label}`}
        okText=""
        resetOnOk
      >
        <div className="field">
          <label htmlFor={`${slug}-new`}>New {what}</label>
          <textarea id={`${slug}-new`} name="text" rows={2} required maxLength={max} />
        </div>
      </ActionForm>
    </section>
  );
}

/** A layer's offsets: ±1 on 4, 5, 6, 7 and 11 only, each with a reason. */
export function Offsets({ v, lang, layer }: { v: VoiceRef; lang: string; layer: Layer }) {
  const used = new Set(layer.offsets.map((o) => o.dim));
  const free = LANGUAGE_SENSITIVE.filter((n) => !used.has(n));
  return (
    <section className="v-sec" aria-labelledby={`${lang}-offsets-h`}>
      <h2 id={`${lang}-offsets-h`}>Offsets</h2>
      <p className="hint">
        −1 or +1 on 4 Orality, 5 Sentence length, 6 Register, 7 Figurative density or 11 Dialogue
        share, each with a reason.
      </p>
      {layer.offsets.length === 0 ? (
        <p className="hint">None: this language follows the core profile.</p>
      ) : (
        <ul className="v-list">
          {layer.offsets.map((o, i) => (
            <li key={o.dim}>
              <span className="pid">
                {o.dim} {DIMENSIONS[o.dim - 1]?.name} {o.delta > 0 ? "+1" : "−1"}
              </span>{" "}
              <span className="c-text">{o.reason}</span>
              <OpButton
                action={voiceListAction}
                hidden={{ ...base(v), list: "layer.offsets", lang, op: "remove", index: String(i) }}
                label={`Remove the offset on ${o.dim}`}
              >
                Remove
              </OpButton>
            </li>
          ))}
        </ul>
      )}
      {free.length > 0 && (
        <ActionForm
          action={voiceListAction}
          hidden={{ ...base(v), list: "layer.offsets", lang, op: "add" }}
          submit="Add offset"
          submitClass="btn"
          label={`Add an offset to ${lang}`}
          resetOnOk
        >
          <div className="fields-row">
            <div className="field">
              <label htmlFor={`${lang}-off-dim`}>Dimension</label>
              <select id={`${lang}-off-dim`} name="dim">
                {free.map((n) => (
                  <option key={n} value={n}>
                    {n} {DIMENSIONS[n - 1]?.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field narrow-field">
              <label htmlFor={`${lang}-off-delta`}>Offset</label>
              <select id={`${lang}-off-delta`} name="delta" defaultValue="1">
                <option value="1">+1</option>
                <option value="-1">−1</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor={`${lang}-off-reason`}>Reason</label>
            <input id={`${lang}-off-reason`} name="reason" maxLength={500} />
          </div>
        </ActionForm>
      )}
    </section>
  );
}

const fmt = (n: number | null) => (n === null ? "" : String(n));

/** A layer's texture targets table, in the order of cowriter's measure list. */
export function Targets({
  v,
  lang,
  targets,
}: {
  v: VoiceRef;
  lang: string;
  targets: TextureTarget[];
}) {
  const rows = sortTargets(targets);
  const used = new Set(targets.map((t) => t.key));
  const index = (key: string) => targets.findIndex((t) => t.key === key);
  return (
    <section className="v-sec" aria-labelledby={`${lang}-targets-h`}>
      <h2 id={`${lang}-targets-h`}>Texture targets ({lang})</h2>
      {rows.length === 0 ? (
        <p className="hint">Not measured yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="lib-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col">Target</th>
                <th scope="col">Range</th>
                <th scope="col">Note</th>
                <th scope="col">
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.key}>
                  <th scope="row">{textureMeasure(t.key)?.label ?? t.key}</th>
                  <td className="mono">{t.target}</td>
                  <td className="mono">{t.low === null ? "" : `${fmt(t.low)}–${fmt(t.high)}`}</td>
                  <td>{t.note}</td>
                  <td>
                    <OpButton
                      action={voiceListAction}
                      hidden={{
                        ...base(v),
                        list: "layer.targets",
                        lang,
                        op: "remove",
                        index: String(index(t.key)),
                      }}
                      label={`Remove ${textureMeasure(t.key)?.label ?? t.key}`}
                    >
                      Remove
                    </OpButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="p-new">
        <summary>Add a target</summary>
        <ActionForm
          action={voiceListAction}
          hidden={{ ...base(v), list: "layer.targets", lang, op: "add" }}
          submit="Add target"
          label={`Add a texture target to ${lang}`}
          resetOnOk
        >
          <MeasureSelect id={`${lang}-t-key`} used={used} />
          <div className="fields-row">
            <NumberField id={`${lang}-t-target`} name="target" label="Target" required />
            <NumberField id={`${lang}-t-low`} name="low" label="Range from" />
            <NumberField id={`${lang}-t-high`} name="high" label="to" />
          </div>
          <div className="field">
            <label htmlFor={`${lang}-t-note`}>Note</label>
            <input id={`${lang}-t-note`} name="note" maxLength={300} />
          </div>
        </ActionForm>
      </details>
    </section>
  );
}

export function MeasureSelect({ id, used }: { id: string; used: Set<string> }) {
  return (
    <div className="field">
      <label htmlFor={id}>Measure</label>
      <select id={id} name="key" required>
        {TEXTURE_MEASURES.filter((m) => !used.has(m.key)).map((m) => (
          <option key={m.key} value={m.key}>
            {m.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function NumberField({
  id,
  name,
  label,
  required,
}: {
  id: string;
  name: string;
  label: string;
  required?: boolean;
}) {
  return (
    <div className="field narrow-field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        inputMode="decimal"
        pattern="[0-9]+([.,][0-9]+)?"
        required={required}
      />
    </div>
  );
}

/** "5 Sentence length and rhythm: 2 (1–3) → 3 (2–4)" lines and changed sections. */
export function History({ items }: { items: HistoryItem[] }) {
  if (items.length === 0) {
    return <p className="hint">No versions yet. Save a version to start the change log.</p>;
  }
  return (
    <ol className="v-history">
      {items.map((h) => (
        <li key={h.id} className="card">
          <div className="row">
            <span className="pid">{h.number}</span>
            <time className="muted small" dateTime={h.createdAt.toISOString()}>
              {h.createdAt.toISOString().slice(0, 10)}
            </time>
          </div>
          <p className="c-text">{h.changeLog}</p>
          {h.diff.dims.length > 0 && (
            <ul className="v-diff">
              {h.diff.dims.map((d) => (
                <li key={d.dimension.number} className="mono small">
                  {d.dimension.number} {d.dimension.name}: {formatDim(d.from)} → {formatDim(d.to)}
                </li>
              ))}
            </ul>
          )}
          {h.diff.sections.length > 0 && (
            <p className="hint">Changed: {h.diff.sections.join(", ")}</p>
          )}
        </li>
      ))}
    </ol>
  );
}

export const groupsOf = () =>
  (Object.keys(GROUPS) as DimensionGroup[]).map((g) => ({
    group: g,
    name: GROUPS[g],
    dims: DIMENSIONS.filter((d) => d.group === g),
  }));
