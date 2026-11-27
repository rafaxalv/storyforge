"use client";

import { useRouter } from "next/navigation";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LazyEditor } from "@/client/lazy-editor";
import { suggestKey } from "@/shared/id-scheme";
import type { RichDoc } from "@/shared/rich-text";
import type { ActionState } from "./action-result";

type FormAction = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * A library form: posts to a server action (works without JavaScript), shows the action's
 * error or "Saved" under the submit button. Fields come in as children.
 *
 * With JavaScript the action runs in a transition instead of through the form's `action`,
 * because React resets a form after its action: a refused value would vanish with the
 * error. A form that creates something (no `id` field) starts fresh after it succeeds.
 */
export function ActionForm({
  action,
  hidden,
  submit,
  okText = "Saved.",
  children,
  testId,
  label,
  resetOnOk,
  submitClass = "btn primary",
  extraButtons,
}: {
  action: FormAction;
  hidden: Record<string, string>;
  submit: string;
  okText?: string;
  children: ReactNode;
  testId?: string;
  label?: string;
  /** Start fresh after success (default: when the form creates something, i.e. has no `id`). */
  resetOnOk?: boolean;
  submitClass?: string;
  extraButtons?: ReactNode;
}) {
  const [state, run, pending] = useActionState<ActionState, FormData>(action, {});
  const creates = resetOnOk ?? !hidden.id;
  // A fresh form (and fresh editors) after something was created.
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    if (creates && state.ok) setGeneration((g) => g + 1);
  }, [state, creates]);
  return (
    <form
      key={generation}
      action={run}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => run(data));
      }}
      className="stack"
      data-testid={testId}
      aria-label={label}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
      <div className="row">
        <button type="submit" className={submitClass} disabled={pending}>
          {pending ? "Saving…" : submit}
        </button>
        {extraButtons}
      </div>
      <p role="status" className={state.error ? "error small" : "ok small"}>
        {state.error ?? (state.ok ? okText : "")}
      </p>
    </form>
  );
}

/** A word field and a key field; the key follows the word until the author edits it. */
export function WordAndKey({
  word,
  keyValue,
  wordLabel,
  keyHint,
  keyPattern,
}: {
  word: string;
  keyValue: string;
  wordLabel: string;
  keyHint: string;
  keyPattern: string;
}) {
  const [key, setKey] = useState(keyValue);
  const touched = useRef(keyValue !== "");
  return (
    <>
      <div className="field">
        <label htmlFor="lex-word">{wordLabel}</label>
        <input
          id="lex-word"
          name="word"
          required
          maxLength={200}
          defaultValue={word}
          onChange={(e) => {
            if (!touched.current) setKey(suggestKey(e.target.value));
          }}
        />
      </div>
      <div className="field">
        <label htmlFor="lex-key">Key</label>
        <input
          id="lex-key"
          name="key"
          className="mono"
          required
          maxLength={60}
          pattern={keyPattern}
          aria-describedby="lex-key-hint"
          value={key}
          onChange={(e) => {
            touched.current = true;
            setKey(e.target.value);
          }}
        />
        <p id="lex-key-hint" className="hint">
          {keyHint}
        </p>
      </div>
    </>
  );
}

/**
 * Upload a PDF or an image into the research library. With JavaScript the file goes up
 * with a progress bar and the new document opens; without it the form posts to the same
 * route, which redirects back to the document.
 */
export function UploadForm({
  bookId,
  folderId,
  accept,
  hint,
}: {
  bookId: string;
  folderId: string;
  accept: string;
  hint: string;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const url = `/api/books/${bookId}/research/files`;

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setError("Choose a file to upload.");
      return;
    }
    setError("");
    setProgress(0);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100));
    };
    xhr.onerror = () => {
      setProgress(null);
      setError("The upload did not reach the server. Check your connection and try again.");
    };
    xhr.onload = () => {
      setProgress(null);
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = null;
      }
      const rec = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
      if (xhr.status === 201 && typeof rec.id === "string" && /^[0-9a-f-]{36}$/i.test(rec.id)) {
        form.reset();
        router.push(`/books/${bookId}/library/research?sel=${rec.id}`);
        router.refresh();
        return;
      }
      setError(
        typeof rec.error === "string" ? rec.error : `The upload failed (status ${xhr.status}).`,
      );
    };
    xhr.send(data);
  }

  return (
    <form
      action={url}
      method="post"
      encType="multipart/form-data"
      onSubmit={onSubmit}
      className="stack"
      aria-label="Upload a file"
    >
      <input type="hidden" name="folderId" value={folderId} />
      <div className="field">
        <label htmlFor="upload-file">File</label>
        <input
          id="upload-file"
          name="file"
          type="file"
          accept={accept}
          required
          aria-describedby="upload-hint"
        />
        <p id="upload-hint" className="hint">
          {hint}
        </p>
      </div>
      <div className="row">
        <button type="submit" className="btn" disabled={progress !== null}>
          {progress === null ? "Upload" : "Uploading…"}
        </button>
      </div>
      {progress !== null && (
        <progress max={100} value={progress} aria-label="Upload progress">
          {progress}%
        </progress>
      )}
      <p role="status" className="error small">
        {error}
      </p>
    </form>
  );
}

/**
 * A collapsible "New …" form at the foot of the panel. `open` is only where it starts
 * (open when the list is empty); after that the author's choice stays across refreshes.
 */
export function PanelNew({
  title,
  open = false,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(open);
  return (
    <details
      className="p-new"
      open={isOpen}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary>{title}</summary>
      {children}
    </details>
  );
}

/**
 * A rich-text field inside a form (a spot's description, a group's intro): the editor's
 * document goes in a hidden field as JSON and is checked by the server like any body.
 */
export function RichField({
  name,
  label,
  initial,
  minHeight = "5rem",
}: {
  name: string;
  label: string;
  initial: RichDoc;
  minHeight?: string;
}) {
  const [json, setJson] = useState(() => JSON.stringify(initial));
  return (
    <div className="field">
      <span>{label}</span>
      <input type="hidden" name={name} value={json} />
      <LazyEditor
        initial={initial}
        label={label}
        nodes="library"
        minHeight={minHeight}
        onChange={(doc) => setJson(JSON.stringify(doc))}
      />
    </div>
  );
}
