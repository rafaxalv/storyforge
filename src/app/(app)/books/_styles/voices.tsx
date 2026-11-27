import Link from "next/link";
import type { Actor } from "@/server/auth/actor";
import { voiceHistory } from "@/server/voices/versions";
import { getVoice, listVoices, type VoicePage } from "@/server/voices/voices";
import { TAGS } from "@/shared/framework";
import { VOICE_TYPES, VOICE_TYPE_LABEL } from "@/shared/id-scheme";
import {
  RULE_SETS,
  VOICE_STATUSES,
  emptyLayer,
  formatVersion,
  isLayerEmpty,
  setPerGroup,
} from "@/shared/voice";
import { ActionForm, PanelNew } from "../library-forms";
import {
  createVoiceAction,
  deleteVoiceAction,
  saveVersionAction,
  voiceProfileAction,
} from "../voice-actions";
import { SaveQueue, VoiceDimEditor } from "./dim-controls";
import { OpButton } from "./forms";
import { libHref, PanelHead } from "../_library/shell";
import { StylesShell, stylesHref } from "./shell";
import {
  History,
  Offsets,
  RefList,
  RuleSet,
  StringList,
  Targets,
  TextForm,
  groupsOf,
  type VoiceRef,
} from "./voice-parts";

const STATUS_LABEL = { draft: "draft", active: "active", retired: "retired" } as const;

function partsOf(page: VoicePage) {
  return [
    { id: "profile", label: "Profile" },
    { id: "rules", label: "Rules" },
    { id: "texture", label: "Texture" },
    ...page.languages.map((l) => ({ id: `lang-${l.code}`, label: l.code })),
    { id: "history", label: "History" },
  ];
}

export async function VoicesSection({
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
  const voices = await listVoices(actor, bookId);
  const selected = voices.find((v) => v.id === sel);
  const page = selected ? await getVoice(actor, bookId, selected.id) : null;
  const href = (s?: string, p?: string) => stylesHref(bookId, "voices", { sel: s, part: p });

  const panel = (
    <>
      <PanelHead
        title="Writing styles"
        id="voices-panel-title"
        extra={<span className="pid">{voices.length}</span>}
      />
      <nav aria-labelledby="voices-panel-title" className="vl-list">
        {voices.map((v) => (
          <Link
            key={v.id}
            href={href(v.id, part)}
            aria-current={v.id === selected?.id ? "true" : undefined}
            scroll={false}
          >
            <span className="vid">
              {v.code}
              {v.status !== "active" && ` · ${STATUS_LABEL[v.status]}`}
            </span>
            <span className="vname">{v.name}</span>
          </Link>
        ))}
        {voices.length === 0 && <p className="p-empty">No voices yet.</p>}
      </nav>
      <PanelNew title="New voice" open={voices.length === 0}>
        <ActionForm
          action={createVoiceAction}
          hidden={{ bookId }}
          submit="Create voice"
          label="New voice"
        >
          <div className="field">
            <label htmlFor="new-voice-type">Type</label>
            <select id="new-voice-type" name="type" defaultValue="narrator">
              {VOICE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {VOICE_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="new-voice-code">Id</label>
            <input
              id="new-voice-code"
              name="code"
              className="mono"
              required
              maxLength={40}
              placeholder="NARR-MAIN"
              aria-describedby="new-voice-code-hint"
            />
            <p id="new-voice-code-hint" className="hint">
              NARR-, AUTHOR-, BASE-, CHAR-…-SPEECH or DOC-, in capitals, digits and hyphens.
            </p>
          </div>
          <div className="field">
            <label htmlFor="new-voice-name">Name</label>
            <input id="new-voice-name" name="name" required maxLength={120} />
          </div>
          <div className="field">
            <label htmlFor="new-voice-copy">Start from</label>
            <select id="new-voice-copy" name="copyOf" defaultValue="">
              <option value="">An empty voice</option>
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  Copy of {v.code}
                </option>
              ))}
            </select>
          </div>
        </ActionForm>
      </PanelNew>
      {page && (
        <>
          <hr className="p-sep" />
          <PanelHead
            title="Stage 1 · Build the voice"
            id="stage1-title"
            extra={<span className="pid">{page.voice.code}</span>}
          />
          <ActionForm
            key={page.voice.id}
            action={voiceProfileAction}
            hidden={{ bookId, id: page.voice.id, version: String(page.voice.version) }}
            submit="Save"
            label="Stage 1 · Build the voice"
          >
            <div className="field">
              <label htmlFor="voice-name">Name</label>
              <input
                id="voice-name"
                name="name"
                required
                maxLength={120}
                defaultValue={page.voice.name}
              />
            </div>
            <div className="fields-row">
              <div className="field">
                <span>Type</span>
                <span className="ui">{VOICE_TYPE_LABEL[page.voice.type]}</span>
              </div>
              <div className="field">
                <label htmlFor="voice-status">Status</label>
                <select id="voice-status" name="status" defaultValue={page.voice.status}>
                  {VOICE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="voice-who">Who and when</label>
              <textarea
                id="voice-who"
                name="whoWhen"
                rows={3}
                maxLength={4000}
                placeholder="Who speaks, to whom, when it is used"
                defaultValue={page.voice.content.whoWhen}
              />
            </div>
            <div className="field">
              <label htmlFor="voice-based">Based on</label>
              <textarea
                id="voice-based"
                name="basedOn"
                rows={2}
                maxLength={4000}
                defaultValue={page.voice.content.basedOn}
              />
            </div>
          </ActionForm>
          <p className="hint">
            {page.latest ? `Version ${formatVersion(page.latest)}` : "No version yet"}
            {page.changed ? " · changed since" : ""}
          </p>
        </>
      )}
    </>
  );

  return (
    <StylesShell bookId={bookId} section="voices" panel={panel}>
      {page ? (
        await VoiceMain({ actor, bookId, page, part: part ?? "profile", href })
      ) : (
        <>
          <div className="eyebrow">Writing styles</div>
          <h1>Voices</h1>
          <p className="hint" style={{ marginTop: 12 }}>
            A voice is defined on the 31-dimension framework, with rules, texture and one language
            layer per book language. Each chapter uses one voice and tunes it.
          </p>
          {voices.length === 0 ? (
            <p className="p-empty">No voices yet. Create the first one in the panel.</p>
          ) : (
            <p className="hint">Select a voice in the panel.</p>
          )}
        </>
      )}
    </StylesShell>
  );
}

async function VoiceMain({
  actor,
  bookId,
  page,
  part,
  href,
}: {
  actor: Actor;
  bookId: string;
  page: VoicePage;
  part: string;
  href: (s?: string, p?: string) => string;
}) {
  const { voice } = page;
  const v: VoiceRef = { bookId, voiceId: voice.id, version: voice.version };
  const parts = partsOf(page);
  const current = parts.some((p) => p.id === part) ? part : "profile";
  const c = voice.content;

  let body;
  if (current === "profile") {
    const perGroup = setPerGroup(c.dims);
    body = (
      <>
        <ActionForm
          key={`tags:${voice.id}`}
          action={voiceProfileAction}
          hidden={{ bookId, id: voice.id, version: String(voice.version) }}
          submit="Save tags"
          submitClass="btn"
          label="Tags"
        >
          <div className="v-tags">
            {TAGS.filter((t) => t.key !== "language").map((t) => (
              <div className="field" key={t.key}>
                <label htmlFor={`tag-${t.key}`}>{t.name}</label>
                <select id={`tag-${t.key}`} name={`tags.${t.key}`} defaultValue={c.tags[t.key]}>
                  <option value="">—</option>
                  {t.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <div className="field">
              <label htmlFor="tag-language">Language</label>
              <input
                id="tag-language"
                name="tags.language"
                maxLength={60}
                list="book-languages"
                defaultValue={c.tags.language}
              />
              <datalist id="book-languages">
                {page.languages.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </datalist>
            </div>
          </div>
          <div className="field">
            <label htmlFor="voice-literacy">Literacy note</label>
            <input
              id="voice-literacy"
              name="literacyNote"
              maxLength={500}
              placeholder="First language, regional speech"
              defaultValue={c.literacyNote}
            />
          </div>
        </ActionForm>
        <SaveQueue version={voice.version}>
          {groupsOf().map((g) => (
            <details key={g.group} className="v-group" open>
              <summary>
                {g.group}. {g.name}{" "}
                <span className="count">
                  {perGroup[g.group] ?? 0}/{g.dims.length} set
                </span>
              </summary>
              {g.dims.map((d) => (
                <VoiceDimEditor
                  key={d.number}
                  bookId={bookId}
                  voiceId={voice.id}
                  dim={d}
                  value={c.dims[d.number - 1] ?? null}
                />
              ))}
            </details>
          ))}
        </SaveQueue>
      </>
    );
  } else if (current === "rules") {
    body = (
      <>
        <RefList
          v={v}
          list="references"
          label="Reference authors (core)"
          refs={c.references}
          authors={page.authors}
        />
        {RULE_SETS.map((s) => (
          <RuleSet
            key={s.key}
            v={v}
            list={`rules.${s.key}`}
            label={s.label}
            rules={c.rules[s.key]}
          />
        ))}
        <section className="v-sec">
          <TextForm v={v} field="neighbours" label="Neighbour voices" value={c.neighbours} />
        </section>
        <section className="v-sec">
          <TextForm v={v} field="openDecisions" label="Open decisions" value={c.openDecisions} />
        </section>
      </>
    );
  } else if (current === "texture") {
    body = (
      <>
        <RefList
          v={v}
          list="texture.blend"
          label="Texture blend"
          refs={c.texture.blend}
          authors={page.authors}
        />
        <StringList
          v={v}
          list="texture.caps"
          label="Pattern caps"
          items={c.texture.caps}
          max={500}
          what="pattern cap"
        />
        <StringList
          v={v}
          list="texture.guidance"
          label="Writer guidance"
          items={c.texture.guidance}
          max={1000}
          what="guidance item"
        />
      </>
    );
  } else if (current === "history") {
    body = <History items={await voiceHistory(actor, bookId, voice.id)} />;
  } else {
    const lang = current.slice(5);
    const layer = c.layers[lang] ?? emptyLayer();
    const name = page.languages.find((l) => l.code === lang)?.name ?? lang;
    body = (
      <>
        <p className="hint">
          Language layer: {name}
          {isLayerEmpty(c.layers[lang]) ? " · not written yet" : ""}
        </p>
        <RefList
          v={v}
          list="layer.references"
          lang={lang}
          label="References"
          refs={layer.references}
          authors={page.authors}
        />
        <Offsets v={v} lang={lang} layer={layer} />
        <section className="v-sec">
          <TextForm
            v={v}
            lang={lang}
            field="vocabulary"
            label="Vocabulary"
            value={layer.vocabulary}
          />
          <TextForm
            v={v}
            lang={lang}
            field="phraseBuilding"
            label="Phrase-building"
            value={layer.phraseBuilding}
          />
          <TextForm
            v={v}
            lang={lang}
            field="address"
            label="Address and dialogue"
            value={layer.address}
          />
          <TextForm
            v={v}
            lang={lang}
            field="literacyMarkers"
            label="Literacy markers"
            value={layer.literacyMarkers}
          />
        </section>
        <StringList
          v={v}
          list="layer.rules"
          lang={lang}
          label="Language rules"
          items={layer.rules}
          max={1000}
          what="language rule"
        />
        <Targets v={v} lang={lang} targets={layer.targets} />
        <section className="v-sec">
          <TextForm
            v={v}
            lang={lang}
            field="functionWords"
            label={`Function-word profile (${lang})`}
            value={layer.functionWords}
            rows={2}
            max={2000}
          />
          <TextForm
            v={v}
            lang={lang}
            field="referenceParagraph"
            label={`Reference paragraph (${lang})`}
            value={layer.referenceParagraph}
            rows={6}
            max={6000}
          />
        </section>
      </>
    );
  }

  const used = page.usedIn;
  return (
    <>
      <div className="eyebrow">Writing styles · {VOICE_TYPE_LABEL[voice.type]}</div>
      <h1 className="mono-title">{voice.code}</h1>
      <div className="meta">
        <span>{voice.name}</span>
        <span className="chip">{STATUS_LABEL[voice.status]}</span>
        <span className="pid" data-testid="voice-version">
          {page.latest ? formatVersion(page.latest) : "no version yet"}
        </span>
        {page.latest && page.changed && (
          <span className="chip warn">changed since {formatVersion(page.latest)}</span>
        )}
      </div>
      {(used.chapters.length > 0 || used.characters.length > 0) && (
        <p className="hint">
          Used in{" "}
          {used.chapters.map((ch) => (
            <Link key={ch.id} className="pid" href={`/books/${bookId}?sel=${ch.id}`}>
              {ch.code}
            </Link>
          ))}{" "}
          {used.characters.map((ch) => (
            <Link key={ch.id} href={libHref(bookId, "characters", { sel: ch.id })}>
              {ch.name}
            </Link>
          ))}
        </p>
      )}
      <details className="card v-save" open={page.changed}>
        <summary>Save version</summary>
        <ActionForm
          action={saveVersionAction}
          hidden={{ bookId, id: voice.id }}
          submit="Save version"
          label="Save version"
          okText="Version saved."
          resetOnOk
        >
          <div className="field">
            <label htmlFor="change-log">Change-log line</label>
            <input
              id="change-log"
              name="changeLog"
              required
              maxLength={500}
              placeholder="What changed and why"
            />
          </div>
          <label className="small">
            <input type="checkbox" name="major" /> Major version (next whole number)
          </label>
        </ActionForm>
      </details>
      <nav className="seg v-parts" aria-label="Voice parts">
        {parts.map((p) => (
          <Link
            key={p.id}
            href={href(voice.id, p.id)}
            aria-current={p.id === current ? "page" : undefined}
            scroll={false}
          >
            {p.label}
          </Link>
        ))}
      </nav>
      <div className="v-body">{body}</div>
      <hr className="p-sep" />
      <OpButton
        action={deleteVoiceAction}
        hidden={{ bookId, id: voice.id }}
        label={`Delete voice ${voice.code}`}
        confirm={`Delete ${voice.code} with its versions and chapter settings? This can't be undone.`}
      >
        Delete voice
      </OpButton>
    </>
  );
}
