"use client";

import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { LazyEditor } from "@/client/lazy-editor";
import { plainText, type NodeSet, type RichDoc } from "@/shared/rich-text";

const AUTOSAVE_MS = 1_000;

export interface SaveResult {
  version?: number;
  error?: string;
  conflict?: boolean;
}

export interface LoadResult {
  body?: RichDoc;
  version?: number;
}

/**
 * The last save sent from this tab for each document. An editor that leaves the screen
 * sends its final save while the next editor of the same document (the Concept panel →
 * the Concept page) is already loading; the newcomer waits for that save and catches up
 * to its version instead of starting from an older one.
 */
const inFlightByDoc = new Map<string, { count: number; last: Promise<unknown> }>();

type Status = "saved" | "dirty" | "saving" | "error" | "conflict";

const STATUS_TEXT: Record<Status, string> = {
  saved: "Saved",
  dirty: "Unsaved changes",
  saving: "Saving…",
  error: "Could not save. Keep typing to retry.",
  conflict: "Changed elsewhere. Reload to see the latest version; your text stays here until then.",
};

/**
 * A rich-text document with autosave (the Concept, research documents, character entries,
 * scenarios, the colour script's curve):
 * - saves about a second after typing stops, one save at a time; edits made during a
 *   save follow it with the newest text;
 * - after a failed save, the next edit (not a timer) retries;
 * - saves once more when the page is hidden or left;
 * - a save from an older version is refused by the server: autosave stops and the
 *   author's text stays on screen with "Copy my text" and "Reload".
 */
export function AutosaveDoc({
  docKey,
  initial,
  version: initialVersion,
  save: saveDoc,
  load,
  label,
  nodes = "concept",
  idPrefix,
  minHeight = "16rem",
  onDocChange,
}: {
  /** Identifies the document across editors in this tab, e.g. `concept:<bookId>`. */
  docKey: string;
  initial: RichDoc;
  version: number;
  save: (body: RichDoc, version: number) => Promise<SaveResult>;
  /** Reads the stored document (used to catch up with another editor's last save). */
  load?: () => Promise<LoadResult>;
  label: string;
  nodes?: NodeSet;
  /** Prefix of the status element's id (`<idPrefix>-status`). */
  idPrefix: string;
  minHeight?: string;
  onDocChange?: (doc: RichDoc) => void;
}) {
  const [status, setStatus] = useState<Status>("saved");
  const version = useRef(initialVersion);
  const latest = useRef<RichDoc>(initial);
  const edits = useRef(0); // bumps on every change
  const savedEdits = useRef(0); // edits covered by the last successful save
  const inFlight = useRef(false);
  const stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const editor = useRef<Editor | null>(null);
  const saveRef = useRef(saveDoc);
  saveRef.current = saveDoc;
  const loadRef = useRef(load);
  loadRef.current = load;
  const changeRef = useRef(onDocChange);
  changeRef.current = onDocChange;

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (stopped.current || inFlight.current || edits.current === savedEdits.current) return;
    inFlight.current = true;
    const sending = edits.current;
    let failed = false;
    setStatus("saving");
    const tracker = inFlightByDoc.get(docKey) ?? { count: 0, last: Promise.resolve() };
    inFlightByDoc.set(docKey, tracker);
    tracker.count += 1;
    try {
      // A plain JSON copy: TipTap builds some attrs objects without Object.prototype, and
      // React sends such objects to a server action as opaque references (a link's href
      // arrives missing, so the save is refused).
      const body = JSON.parse(JSON.stringify(latest.current)) as RichDoc;
      const pending = saveRef.current(body, version.current);
      tracker.last = pending.catch(() => undefined);
      const result = await pending;
      if (result.conflict) {
        stopped.current = true;
        setStatus("conflict");
        return;
      }
      if (result.error || result.version === undefined) {
        failed = true;
        setStatus("error");
        return;
      }
      version.current = result.version;
      savedEdits.current = sending;
      setStatus(edits.current === sending ? "saved" : "dirty");
    } catch {
      failed = true;
      setStatus("error");
    } finally {
      inFlight.current = false;
      tracker.count -= 1;
    }
    if (!failed && !stopped.current && edits.current !== savedEdits.current)
      timer.current = setTimeout(() => void save(), AUTOSAVE_MS);
  }, [docKey]);

  const onChange = useCallback(
    (doc: RichDoc) => {
      if (stopped.current) return;
      latest.current = doc;
      changeRef.current?.(doc);
      edits.current += 1;
      setStatus("dirty");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), AUTOSAVE_MS);
    },
    [save],
  );

  const onReady = useCallback(
    (e: Editor) => {
      editor.current = e;
      const tracker = inFlightByDoc.get(docKey);
      const loader = loadRef.current;
      if (!tracker || tracker.count === 0 || !loader) return;
      void tracker.last
        .then(() => loader())
        .then((r) => {
          if (!r.body || r.version === undefined || r.version <= version.current) return;
          if (edits.current !== 0) return; // the author already typed here; keep their text
          version.current = r.version;
          latest.current = r.body;
          editor.current?.commands.setContent(r.body, { emitUpdate: false });
          changeRef.current?.(r.body);
        });
    },
    [docKey],
  );

  useEffect(() => {
    const flush = () => void save();
    const onVisibility = () => document.visibilityState === "hidden" && flush();
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (edits.current !== savedEdits.current && !stopped.current) {
        flush();
        e.preventDefault();
      }
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
      flush(); // leaving the page inside the app
    };
  }, [save]);

  return (
    <div>
      <div className="row" style={{ minHeight: 30 }}>
        <p
          id={`${idPrefix}-status`}
          role="status"
          style={{ margin: 0 }}
          className={status === "conflict" || status === "error" ? "notice" : "muted small ui"}
        >
          {STATUS_TEXT[status]}
        </p>
        {status === "conflict" && (
          <>
            <button
              type="button"
              onClick={() => void navigator.clipboard?.writeText(plainText(latest.current))}
            >
              Copy my text
            </button>
            <button type="button" onClick={() => window.location.reload()}>
              Reload
            </button>
          </>
        )}
      </div>
      <LazyEditor
        initial={initial}
        label={label}
        nodes={nodes}
        onChange={onChange}
        onReady={onReady}
        minHeight={minHeight}
      />
    </div>
  );
}
