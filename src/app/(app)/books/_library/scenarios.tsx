import Link from "next/link";
import { AutosaveDoc } from "@/client/autosave-doc";
import type { Actor } from "@/server/auth/actor";
import {
  getColourScript,
  getScenario,
  listScenarios,
  type ColourRowView,
  type ScenarioListItem,
  type ScenarioView,
} from "@/server/library/scenarios";
import { SCENARIO_KEY_HINT, SLUG_KEY, SLUG_KEY_HINT } from "@/shared/id-scheme";
import { COLOUR_COLUMNS } from "@/shared/library";
import { emptyDoc, plainText, type RichDoc } from "@/shared/rich-text";
import { ItemButton, MoveButtons } from "../forms";
import {
  loadScenarioSectionAction,
  saveColourCurveAction,
  saveColourRowAction,
  saveScenarioAction,
  saveScenarioSectionAction,
  saveSpotAction,
} from "../library-actions";
import { ActionForm, RichField } from "../library-forms";
import { libHref, LibraryShell, PanelHead, PanelNew, plural } from "./shell";

const PARTS = [
  { id: "body", label: "Description" },
  { id: "traps", label: "Anachronism traps" },
  { id: "established", label: "Established details" },
] as const;
type Part = (typeof PARTS)[number]["id"];

/** Bases in key order, each followed by its periods. */
function basesWithPeriods(list: ScenarioListItem[]) {
  return list
    .filter((s) => s.kind === "base")
    .map((b) => ({ base: b, periods: list.filter((p) => p.baseId === b.id) }));
}

function ScenarioFields({
  s,
  bases,
  idPrefix,
}: {
  s?: ScenarioView;
  bases: ScenarioListItem[];
  idPrefix: string;
}) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-key`}>Key</label>
        <input
          id={`${idPrefix}-key`}
          name="key"
          className="mono"
          required
          maxLength={80}
          aria-describedby={`${idPrefix}-key-hint`}
          defaultValue={s?.key ?? ""}
        />
        <p id={`${idPrefix}-key-hint`} className="hint">
          {SCENARIO_KEY_HINT}
        </p>
      </div>
      {!s && (
        <div className="field">
          <label htmlFor={`${idPrefix}-base`}>Period of</label>
          <select id={`${idPrefix}-base`} name="baseId" defaultValue="">
            <option value="">(none: this is a base place)</option>
            {bases.map((b) => (
              <option key={b.id} value={b.id}>
                {b.key}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="fields-row">
        <div className="field">
          <label htmlFor={`${idPrefix}-place`}>Place</label>
          <input
            id={`${idPrefix}-place`}
            name="place"
            required
            maxLength={120}
            defaultValue={s?.place ?? ""}
          />
        </div>
        {(!s || s.kind === "period") && (
          <div className="field">
            <label htmlFor={`${idPrefix}-period`}>Period</label>
            <input
              id={`${idPrefix}-period`}
              name="period"
              maxLength={120}
              defaultValue={s?.period ?? ""}
            />
          </div>
        )}
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-truth`}>Truth line</label>
        <input
          id={`${idPrefix}-truth`}
          name="truthLine"
          maxLength={500}
          defaultValue={s?.truthLine ?? ""}
        />
      </div>
      <div className="field">
        <label htmlFor={`${idPrefix}-used`}>Used by</label>
        <input
          id={`${idPrefix}-used`}
          name="usedBy"
          maxLength={500}
          defaultValue={s?.usedBy ?? ""}
        />
      </div>
    </>
  );
}

export async function ScenariosSection({
  actor,
  bookId,
  sel,
  part,
}: {
  actor: Actor;
  bookId: string;
  sel?: string;
  part?: string;
}) {
  const list = await listScenarios(actor, bookId);
  const href = (s?: string, p?: string) => libHref(bookId, "scenarios", { sel: s, part: p });
  const selItem = list.find((s) => s.id === sel);
  const scenario = selItem ? await getScenario(actor, bookId, selItem.id) : undefined;
  const tree = basesWithPeriods(list);
  const bases = list.filter((s) => s.kind === "base");
  const link = (s: ScenarioListItem, label: string) => (
    <Link
      href={href(s.id)}
      aria-current={s.id === scenario?.id ? "true" : undefined}
      scroll={false}
    >
      <span className="p-title">{label}</span>
      <span className="pid">{s.key}</span>
    </Link>
  );

  const panel = (
    <>
      <PanelHead
        title="Scenarios"
        id="scenario-panel-title"
        extra={<span className="pid">{list.length}</span>}
      />
      <nav aria-labelledby="scenario-panel-title" className="p-nav">
        {list.length === 0 && <p className="p-empty">No scenarios yet.</p>}
        <ul className="p-tree">
          {tree.map(({ base, periods }) => (
            <li key={base.id}>
              {link(base, base.place)}
              {periods.length > 0 && (
                <ul className="p-tree">
                  {periods.map((p) => (
                    <li key={p.id}>{link(p, p.period || p.place)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
          {/* Periods whose base is not a base (should not happen) still show. */}
          {list
            .filter((s) => s.kind === "period" && !bases.some((b) => b.id === s.baseId))
            .map((p) => (
              <li key={p.id}>{link(p, p.place)}</li>
            ))}
        </ul>
      </nav>
      <hr className="p-sep" />
      <PanelNew title="New scenario" open={list.length === 0}>
        <ActionForm
          action={saveScenarioAction}
          hidden={{ bookId }}
          submit="Create scenario"
          label="New scenario"
        >
          <ScenarioFields bases={bases} idPrefix="new-scenario" />
        </ActionForm>
      </PanelNew>
    </>
  );

  if (!scenario) {
    return (
      <LibraryShell bookId={bookId} section="scenarios" panel={panel}>
        <div className="eyebrow">Library</div>
        <h1>Scenarios</h1>
        <div className="meta">
          <span>{plural(bases.length, "place")}</span>
          <span>{plural(list.length - bases.length, "period")}</span>
        </div>
        <p className="notice" style={{ marginTop: 16 }}>
          {list.length === 0
            ? "A scenario is a place, and a period is that place at a time in the story. Each has its description, its anachronism traps and the details the text has established, plus named spots that chapters can point at."
            : "Select a scenario in the panel."}
        </p>
      </LibraryShell>
    );
  }

  const current: Part = PARTS.some((p) => p.id === part) ? (part as Part) : "body";
  const base = list.find((s) => s.id === scenario.baseId);
  return (
    <LibraryShell bookId={bookId} section="scenarios" panel={panel}>
      <div className="eyebrow">Scenario{base ? ` · period of ${base.place}` : ""}</div>
      <h1>
        {scenario.kind === "period" && scenario.period
          ? `${scenario.place}, ${scenario.period}`
          : scenario.place}
      </h1>
      <div className="meta">
        <span className="pid">{scenario.key}</span>
        {scenario.truthLine && <span>{scenario.truthLine}</span>}
      </div>

      <details className="card" style={{ marginTop: 16 }}>
        <summary>Key, place, period, truth line and used by</summary>
        <ActionForm
          key={scenario.id}
          action={saveScenarioAction}
          hidden={{ bookId, id: scenario.id }}
          submit="Save"
          label="Scenario details"
        >
          <ScenarioFields s={scenario} bases={bases} idPrefix="scenario" />
        </ActionForm>
      </details>

      <nav className="seg" aria-label="Scenario sections" style={{ marginTop: 16 }}>
        {PARTS.map((p) => (
          <Link
            key={p.id}
            href={href(scenario.id, p.id === "body" ? undefined : p.id)}
            aria-current={p.id === current ? "page" : undefined}
            scroll={false}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <div className="doc">
        <AutosaveDoc
          key={`${scenario.id}:${current}`}
          // One version covers the three sections, so they share a key: switching sections
          // waits for the last save and catches up to its version.
          docKey={`scenario:${scenario.id}`}
          initial={scenario[current]}
          version={scenario.version}
          save={saveScenarioSectionAction.bind(null, bookId, scenario.id, current)}
          load={loadScenarioSectionAction.bind(null, bookId, scenario.id, current)}
          label={`${PARTS.find((p) => p.id === current)?.label}: ${scenario.key}`}
          nodes="library"
          idPrefix="scenario-section"
        />
      </div>

      <Spots bookId={bookId} scenario={scenario} />

      <div className="row" style={{ marginTop: 24 }}>
        <ItemButton
          bookId={bookId}
          op="scenario.remove"
          id={scenario.id}
          label={`Delete scenario ${scenario.key}`}
        >
          Delete scenario
        </ItemButton>
        <Link href={href()} className="btn" scroll={false}>
          Done
        </Link>
      </div>
      {scenario.kind === "base" && (
        <p className="hint">A place with periods can be deleted once its periods are gone.</p>
      )}
    </LibraryShell>
  );
}

function SpotFields({
  idPrefix,
  keyValue,
  body,
}: {
  idPrefix: string;
  keyValue: string;
  body: RichDoc;
}) {
  return (
    <>
      <div className="field">
        <label htmlFor={`${idPrefix}-key`}>Key</label>
        <input
          id={`${idPrefix}-key`}
          name="key"
          className="mono"
          required
          maxLength={60}
          pattern={SLUG_KEY.source}
          title={SLUG_KEY_HINT}
          defaultValue={keyValue}
        />
      </div>
      <RichField name="body" label="Description" initial={body} />
    </>
  );
}

function Spots({ bookId, scenario }: { bookId: string; scenario: ScenarioView }) {
  return (
    <section className="plan-sec" aria-labelledby="spots-title">
      <header>
        <h2 id="spots-title">
          Spots <span className="count">{scenario.spots.length}</span>
        </h2>
      </header>
      <p className="hint">
        A chapter points at a spot as <span className="mono">{scenario.key}#key</span>.
      </p>
      {scenario.spots.length > 0 && (
        <ol className="plain-list cells">
          {scenario.spots.map((s, i) => (
            <li key={s.id} className="cell" data-testid="spot">
              <div className="c-head">
                <span className="pid">{`${scenario.key}#${s.key}`}</span>
                <span className="c-tools">
                  <MoveButtons
                    bookId={bookId}
                    kind="spot"
                    id={s.id}
                    name={`spot ${s.key}`}
                    first={i === 0}
                    last={i === scenario.spots.length - 1}
                  />
                  <ItemButton
                    bookId={bookId}
                    op="spot.remove"
                    id={s.id}
                    label={`Delete spot ${s.key}`}
                  >
                    Delete
                  </ItemButton>
                </span>
              </div>
              <p className="c-text">
                {plainText(s.body) || <span className="muted">No description.</span>}
              </p>
              <details>
                <summary className="small">Edit spot</summary>
                <ActionForm
                  action={saveSpotAction}
                  hidden={{ bookId, id: s.id }}
                  submit="Save spot"
                  label={`Edit spot ${s.key}`}
                >
                  <SpotFields idPrefix={`spot-${s.id}`} keyValue={s.key} body={s.body} />
                </ActionForm>
              </details>
            </li>
          ))}
        </ol>
      )}
      <PanelNew title="Add a spot" open={scenario.spots.length === 0}>
        <ActionForm
          action={saveSpotAction}
          hidden={{ bookId, scenarioId: scenario.id }}
          submit="Add spot"
          okText="Spot added."
          label="Add a spot"
        >
          <SpotFields idPrefix="new-spot" keyValue="" body={emptyDoc()} />
        </ActionForm>
      </PanelNew>
    </section>
  );
}

// ------------------------------------------------------------------ colour script

function RowFields({
  row,
  scenarios,
  idPrefix,
}: {
  row?: ColourRowView;
  scenarios: ScenarioListItem[];
  idPrefix: string;
}) {
  return (
    <>
      <div className="fields-row">
        <div className="field">
          <label htmlFor={`${idPrefix}-scenario`}>Scenario</label>
          <select
            id={`${idPrefix}-scenario`}
            name="scenarioId"
            defaultValue={row?.scenarioId ?? ""}
          >
            <option value="">(none)</option>
            {scenarios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.key}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-label`}>Label</label>
          <input
            id={`${idPrefix}-label`}
            name="label"
            maxLength={500}
            defaultValue={row?.label ?? ""}
          />
        </div>
      </div>
      {COLOUR_COLUMNS.map(([k, label]) => (
        <div key={k} className="field">
          <label htmlFor={`${idPrefix}-${k}`}>{label}</label>
          <input id={`${idPrefix}-${k}`} name={k} maxLength={500} defaultValue={row?.[k] ?? ""} />
        </div>
      ))}
    </>
  );
}

export async function ColourScriptSection({
  actor,
  bookId,
  sel,
}: {
  actor: Actor;
  bookId: string;
  sel?: string;
}) {
  const [cs, scenarios] = await Promise.all([
    getColourScript(actor, bookId),
    listScenarios(actor, bookId),
  ]);
  const href = (s?: string) => libHref(bookId, "colour-script", { sel: s });
  const selected = cs.rows.find((r) => r.id === sel);

  const panel = (
    <>
      {selected ? (
        <>
          <PanelHead title="Edit row" id="row-panel-title" />
          <ActionForm
            key={selected.id}
            action={saveColourRowAction}
            hidden={{ bookId, id: selected.id }}
            submit="Save row"
            label="Edit row"
          >
            <RowFields row={selected} scenarios={scenarios} idPrefix="edit-row" />
          </ActionForm>
          <div className="row">
            <ItemButton
              bookId={bookId}
              op="colourRow.remove"
              id={selected.id}
              label="Delete this row"
            >
              Delete row
            </ItemButton>
            <Link href={href()} className="btn" scroll={false}>
              Done
            </Link>
          </div>
        </>
      ) : (
        <>
          <PanelHead title="Add a row" id="row-panel-title" />
          <ActionForm
            action={saveColourRowAction}
            hidden={{ bookId }}
            submit="Add row"
            okText="Row added."
            label="Add a row"
          >
            <RowFields scenarios={scenarios} idPrefix="new-row" />
          </ActionForm>
        </>
      )}
    </>
  );

  return (
    <LibraryShell bookId={bookId} section="colour-script" panel={panel}>
      <div className="eyebrow">Library</div>
      <h1>Colour script</h1>
      <div className="meta">
        <span>{plural(cs.rows.length, "row")}</span>
      </div>
      <section className="plan-sec" aria-labelledby="curve-title">
        <header>
          <h2 id="curve-title">The curve</h2>
        </header>
        <div className="doc">
          <AutosaveDoc
            docKey={`colour:${bookId}`}
            initial={cs.curve}
            version={cs.version}
            save={saveColourCurveAction.bind(null, bookId)}
            label="Colour script curve"
            nodes="library"
            idPrefix="colour-curve"
            minHeight="10rem"
          />
        </div>
      </section>
      <section className="plan-sec" aria-labelledby="rows-title">
        <header>
          <h2 id="rows-title">
            Scenarios in story order <span className="count">{cs.rows.length}</span>
          </h2>
        </header>
        {cs.rows.length === 0 ? (
          <p className="p-empty">No rows yet. Add one in the panel.</p>
        ) : (
          <div className="table-wrap">
            <table className="lib-table">
              <thead>
                <tr>
                  <th scope="col">Scenario</th>
                  {COLOUR_COLUMNS.map(([k, l]) => (
                    <th key={k} scope="col">
                      {l}
                    </th>
                  ))}
                  <th scope="col">
                    <span className="visually-hidden">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {cs.rows.map((r, i) => (
                  <tr key={r.id} aria-selected={r.id === selected?.id} data-testid="colour-row">
                    <th scope="row">
                      <Link href={r.id === selected?.id ? href() : href(r.id)} scroll={false}>
                        {r.scenarioKey ? <span className="mono">{r.scenarioKey}</span> : null}
                        {r.label && <span> {r.label}</span>}
                        {!r.scenarioKey && !r.label && "(row)"}
                      </Link>
                      {!r.scenarioKey && (
                        <>
                          {" "}
                          <span className="chip warn">no scenario</span>
                        </>
                      )}
                    </th>
                    {COLOUR_COLUMNS.map(([k]) => (
                      <td key={k}>{r[k]}</td>
                    ))}
                    <td className="c-tools">
                      <MoveButtons
                        bookId={bookId}
                        kind="colourRow"
                        id={r.id}
                        name={`row ${i + 1}`}
                        first={i === 0}
                        last={i === cs.rows.length - 1}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </LibraryShell>
  );
}
