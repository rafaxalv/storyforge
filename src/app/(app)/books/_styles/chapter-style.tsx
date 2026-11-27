import Link from "next/link";
import type { Actor } from "@/server/auth/actor";
import { getChapterStyle } from "@/server/voices/chapter-style";
import { textureMeasure } from "@/shared/texture-measures";
import { SETTING_STATUS_LABEL, SETTING_STATUSES } from "@/shared/voice";
import { ActionForm } from "../library-forms";
import { chapterSettingAction, chapterTextureAction, chapterVoiceAction } from "../voice-actions";
import { SaveQueue, TuneSlider } from "./dim-controls";
import { OpButton } from "./forms";
import { PanelHead } from "../_library/shell";
import { stylesHref } from "./shell";
import { MeasureSelect, NumberField, groupsOf } from "./voice-parts";

/**
 * A selected chapter's Writing style in the Chapters panel (the Desk's side panel): the
 * voice in use and, for it, the tuning sliders, reason, status and texture overrides.
 */
export async function ChapterStyleSection({
  actor,
  bookId,
  chapterId,
}: {
  actor: Actor;
  bookId: string;
  chapterId: string;
}) {
  const style = await getChapterStyle(actor, bookId, chapterId);
  const { voice, setting } = style;
  const ids = (extra: Record<string, string> = {}) => ({
    bookId,
    chapterId,
    voiceId: voice?.id ?? "",
    version: String(setting?.version ?? 0),
    ...extra,
  });

  return (
    <section className="chapter-style" aria-labelledby="chapter-style-title">
      <PanelHead
        title="Writing style"
        id="chapter-style-title"
        extra={voice && <span className="pid">{voice.code}</span>}
      />
      {style.options.length === 0 ? (
        <p className="hint">
          No voices yet. Create one in{" "}
          <Link href={stylesHref(bookId, "voices")}>Writing styles</Link>.
        </p>
      ) : (
        <ActionForm
          key={`voice:${voice?.id ?? ""}`}
          action={chapterVoiceAction}
          hidden={{ bookId, chapterId }}
          submit="Use voice"
          submitClass="btn"
          okText=""
          label="Voice in use"
        >
          <div className="field">
            <label htmlFor="chapter-voice">Voice</label>
            <select id="chapter-voice" name="voiceId" defaultValue={voice?.id ?? ""}>
              <option value="">(no voice yet)</option>
              {style.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.code} · {o.name}
                </option>
              ))}
            </select>
          </div>
        </ActionForm>
      )}
      {voice && setting && (
        <>
          <p className="tuning-line" data-testid="tuning-line">
            {style.tuningLine
              ? `Tuning: ${style.tuningLine}`
              : "No tuning: the voice's base values"}
          </p>
          <div className="row">
            {SETTING_STATUSES.map((s) => (
              <OpButton
                key={s}
                action={chapterSettingAction}
                hidden={ids({ status: s })}
                label={`Mark ${SETTING_STATUS_LABEL[s]}`}
                className={setting.status === s ? "btn primary" : "btn"}
                disabled={setting.status === s}
              >
                {SETTING_STATUS_LABEL[s]}
              </OpButton>
            ))}
            <OpButton
              action={chapterSettingAction}
              hidden={ids({ op: "reset" })}
              label="Reset to voice base"
              disabled={Object.keys(setting.tuning).length === 0}
            >
              Reset to voice base
            </OpButton>
          </div>
          <ActionForm
            key={`reason:${voice.id}`}
            action={chapterSettingAction}
            hidden={ids()}
            submit="Save reason"
            submitClass="btn"
            label="Reason for the tuning"
          >
            <div className="field">
              <label htmlFor="chapter-reason">Reason for the tuning</label>
              <textarea
                id="chapter-reason"
                name="reason"
                rows={3}
                maxLength={2000}
                placeholder="Why this chapter departs from the voice"
                defaultValue={setting.reason}
              />
            </div>
          </ActionForm>
          <SaveQueue version={setting.version}>
            {groupsOf().map((g) => (
              <details key={g.group} className="dim-group" open={g.group !== "G"}>
                <summary>
                  {g.group}. {g.name}
                </summary>
                {g.dims.map((d) => (
                  <TuneSlider
                    key={d.number}
                    bookId={bookId}
                    chapterId={chapterId}
                    voiceId={voice.id}
                    dim={d}
                    voiceDim={voice.dims[d.number - 1] ?? null}
                    offset={setting.tuning[String(d.number)] ?? 0}
                    overridden={setting.overrides.includes(d.number)}
                  />
                ))}
              </details>
            ))}
          </SaveQueue>
          <h3 className="v-label">Texture overrides</h3>
          {setting.texture.length === 0 ? (
            <p className="hint">None: the voice&apos;s targets, moved by the tuning.</p>
          ) : (
            <ul className="v-list">
              {setting.texture.map((t) => (
                <li key={t.key}>
                  <span className="c-text">
                    {textureMeasure(t.key)?.label ?? t.key} ={" "}
                    <span className="mono">{t.target}</span>
                    {t.low !== null && (
                      <span className="mono">
                        {" "}
                        ({t.low}–{t.high})
                      </span>
                    )}
                  </span>
                  <OpButton
                    action={chapterTextureAction}
                    hidden={ids({ op: "remove", key: t.key })}
                    label={`Remove the override of ${textureMeasure(t.key)?.label ?? t.key}`}
                  >
                    Remove
                  </OpButton>
                </li>
              ))}
            </ul>
          )}
          <details className="p-new">
            <summary>Add a texture override</summary>
            <ActionForm
              action={chapterTextureAction}
              hidden={ids({ op: "add" })}
              submit="Add override"
              label="Add a texture override"
            >
              <MeasureSelect id="override-key" used={new Set(setting.texture.map((t) => t.key))} />
              <div className="fields-row">
                <NumberField id="override-target" name="target" label="Target" required />
                <NumberField id="override-low" name="low" label="Range from" />
                <NumberField id="override-high" name="high" label="to" />
              </div>
            </ActionForm>
          </details>
          <p className="hint">
            <Link href={stylesHref(bookId, "voices", { sel: voice.id })}>
              Open {voice.code} in Writing styles
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
