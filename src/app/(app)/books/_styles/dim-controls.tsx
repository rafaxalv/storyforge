"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { DimSlider } from "@/client/dim-slider";
import type { Dimension } from "@/shared/framework";
import { SCENE_LEVEL } from "@/shared/framework";
import { TUNING_REFUSAL, moveBase, type DimValue } from "@/shared/voice";
import type { ActionState } from "../action-result";
import { chapterTuneAction, voiceDimAction } from "../voice-actions";

/**
 * One queue per edited row (a voice, or a chapter's setting for a voice): saves run one at
 * a time, each with the version the previous save returned, so quick slider moves never
 * trip the stale-write check. The page's own version wins when it is newer (a refresh).
 */
type Run = (save: (version: number) => Promise<ActionState>) => Promise<ActionState>;
const QueueContext = createContext<Run | null>(null);

export function SaveQueue({ version, children }: { version: number; children: ReactNode }) {
  const current = useRef(version);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (version > current.current) current.current = version;
  }, [version]);
  const router = useRouter();
  const run = useCallback<Run>(
    (save) => {
      const next = chain.current.then(async () => {
        const result = await save(current.current);
        if (typeof result.version === "number") current.current = result.version;
        // Changed elsewhere: fetch the page again; its newer version replaces ours.
        if (result.conflict) router.refresh();
        return result;
      });
      chain.current = next.catch(() => undefined);
      return next;
    },
    [router],
  );
  return <QueueContext.Provider value={run}>{children}</QueueContext.Provider>;
}

function useQueue(): Run {
  const run = useContext(QueueContext);
  if (!run) throw new Error("SaveQueue missing");
  return run;
}

const scoreOptions = [1, 2, 3, 4, 5];

/** A voice's dimension: base slider, range ends, note; or "Set" when not set yet. */
export function VoiceDimEditor({
  bookId,
  voiceId,
  dim,
  value,
}: {
  bookId: string;
  voiceId: string;
  dim: Dimension;
  value: DimValue | null;
}) {
  const run = useQueue();
  const [local, setLocal] = useState(value);
  const [error, setError] = useState("");
  const pending = useRef(0);
  const key = JSON.stringify(value);
  useEffect(() => {
    if (pending.current === 0) setLocal(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `value`
  }, [key]);

  async function save(next: DimValue | null) {
    setLocal(next);
    setError("");
    pending.current++;
    const result = await run((version) =>
      voiceDimAction(bookId, voiceId, version, dim.number, next),
    );
    pending.current--;
    if (result.error) {
      setError(result.error);
      setLocal(value);
    }
  }

  const id = `dim-${dim.number}`;
  return (
    <div className="dim" data-testid={id}>
      <div className="dim-head">
        <label htmlFor={local ? id : undefined} title={`${dim.low} ↔ ${dim.high}`}>
          {dim.number}. {dim.name}
        </label>
        <span className="val">
          {local ? `${local.base} (${local.min}–${local.max})` : "not set"}
        </span>
      </div>
      {local ? (
        <>
          <DimSlider
            id={id}
            dim={dim}
            value={local.base}
            base={local.base}
            min={local.min}
            max={local.max}
            describedBy={`${id}-poles`}
            onChange={(k) => void save(moveBase(local, k))}
          />
          <div className="dim-poles" id={`${id}-poles`}>
            <span>1 · {dim.low}</span>
            <span>5 · {dim.high}</span>
          </div>
          <div className="dim-range row">
            <label>
              Range{" "}
              <select
                aria-label={`${dim.name}: lowest`}
                value={local.min}
                onChange={(e) => void save({ ...local, min: Number(e.target.value) })}
              >
                {scoreOptions.map((k) => (
                  <option key={k} value={k} disabled={k > local.base}>
                    {k}
                  </option>
                ))}
              </select>
              –
              <select
                aria-label={`${dim.name}: highest`}
                value={local.max}
                onChange={(e) => void save({ ...local, max: Number(e.target.value) })}
              >
                {scoreOptions.map((k) => (
                  <option key={k} value={k} disabled={k < local.base}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <input
              className="dim-note"
              aria-label={`${dim.name}: note`}
              placeholder="Note"
              maxLength={300}
              defaultValue={local.note}
              key={local.note}
              onBlur={(e) => {
                if (e.target.value !== local.note) void save({ ...local, note: e.target.value });
              }}
            />
            <button type="button" className="btn small-btn" onClick={() => void save(null)}>
              Clear
            </button>
          </div>
          {local.note && <p className="dim-note-text">{local.note}</p>}
        </>
      ) : (
        <div className="row">
          <span className="hint">
            1 · {dim.low} — 5 · {dim.high}
          </span>
          <button
            type="button"
            className="btn"
            aria-label={`Set ${dim.name}`}
            onClick={() => void save({ base: 3, min: 2, max: 4, note: "" })}
          >
            Set
          </button>
        </div>
      )}
      <p role="status" className="error small">
        {error}
      </p>
    </div>
  );
}

/** A chapter's tuning of one dimension, inside the voice's range unless overridden. */
export function TuneSlider({
  bookId,
  chapterId,
  voiceId,
  dim,
  voiceDim,
  offset,
  overridden,
}: {
  bookId: string;
  chapterId: string;
  voiceId: string;
  dim: Dimension;
  voiceDim: DimValue | null;
  offset: number;
  overridden: boolean;
}) {
  const run = useQueue();
  const value = voiceDim ? voiceDim.base + offset : null;
  const [local, setLocal] = useState(value);
  const [override, setOverride] = useState(overridden);
  const [message, setMessage] = useState("");
  const pending = useRef(0);
  useEffect(() => {
    if (pending.current === 0) {
      setLocal(value);
      setOverride(overridden);
    }
  }, [value, overridden]);

  const scene = SCENE_LEVEL.includes(dim.number);
  const id = `tune-${dim.number}`;
  const outside = !!voiceDim && local !== null && (local < voiceDim.min || local > voiceDim.max);

  async function save(k: number, allow: boolean) {
    if (!voiceDim) return;
    if (!allow && (k < voiceDim.min || k > voiceDim.max)) {
      setMessage(
        `Limited to ${voiceDim.min}–${voiceDim.max} in a chapter. To go further, change the voice in Writing styles, or override it with a reason.`,
      );
      return;
    }
    setLocal(k);
    setMessage("");
    pending.current++;
    const result = await run((version) =>
      chapterTuneAction(bookId, chapterId, voiceId, version, {
        n: dim.number,
        value: k,
        override: allow,
      }),
    );
    pending.current--;
    if (result.error) {
      setMessage(result.error);
      setLocal(value);
    }
  }

  const off = local !== null && voiceDim ? local - voiceDim.base : 0;
  return (
    <div className={`dim${outside ? " outside" : ""}`} data-testid={id}>
      <div className="dim-head">
        <label htmlFor={voiceDim && !scene ? id : undefined} title={`${dim.low} ↔ ${dim.high}`}>
          {dim.number}. {dim.name}
        </label>
        <span className={off !== 0 ? "val tuned" : "val"}>
          {local === null
            ? "not set"
            : `${local}${off !== 0 ? ` (${off > 0 ? "+" : ""}${off})` : ""}`}
          {outside && <span className="chip warn">outside the range</span>}
        </span>
      </div>
      {voiceDim ? (
        <DimSlider
          id={id}
          dim={dim}
          value={local ?? voiceDim.base}
          base={voiceDim.base}
          min={voiceDim.min}
          max={voiceDim.max}
          disabled={scene}
          describedBy={scene ? `${id}-scene` : undefined}
          onChange={(k) => void save(k, override)}
        />
      ) : (
        <p className="hint">The voice has not set this dimension.</p>
      )}
      {scene && voiceDim && (
        <p className="hint" id={`${id}-scene`}>
          {TUNING_REFUSAL.scene}
        </p>
      )}
      {!scene && voiceDim && (
        <label className="dim-override small">
          <input
            type="checkbox"
            checked={override}
            onChange={(e) => {
              if (!e.target.checked && outside) {
                setMessage(
                  `Move this value back inside ${voiceDim.min}–${voiceDim.max} before removing the override.`,
                );
                return;
              }
              setOverride(e.target.checked);
            }}
          />{" "}
          Override the voice&apos;s range
        </label>
      )}
      <p role="status" className="error small">
        {message}
      </p>
    </div>
  );
}
