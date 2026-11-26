import Link from "next/link";
import { AutosaveDoc } from "@/client/autosave-doc";
import { getDoc, getResearchIndex, type DocView, type FolderView } from "@/server/library/research";
import { UPLOAD_TYPES_HINT } from "@/server/storage/sniff";
import type { Actor } from "@/server/auth/actor";
import { ItemButton } from "../forms";
import {
  createDocAction,
  saveDocBodyAction,
  saveFolderAction,
  updateDocMetaAction,
} from "../library-actions";
import { ActionForm, UploadForm } from "../library-forms";
import {
  formatBytes,
  libHref,
  LibraryShell,
  PanelHead,
  PanelNew,
  plural,
  TruthChip,
} from "./shell";

const KIND_LABEL = { md: "Text", pdf: "PDF", image: "Image" } as const;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/gif";

/** Folder ids from the top down to `id`. */
function pathOf(folders: FolderView[], id: string | null): FolderView[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const out: FolderView[] = [];
  for (let f = id ? byId.get(id) : undefined; f; f = f.parentId ? byId.get(f.parentId) : undefined)
    out.unshift(f);
  return out;
}

/** Folders as "a / b / c" options, in tree order. */
function folderOptions(folders: FolderView[]): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  const walk = (parentId: string | null, prefix: string) => {
    for (const f of folders
      .filter((x) => x.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name))) {
      out.push({ id: f.id, label: prefix + f.name });
      walk(f.id, `${prefix}${f.name} / `);
    }
  };
  walk(null, "");
  return out;
}

function FolderSelect({
  name,
  id,
  options,
  value,
  topLabel = "(top level)",
}: {
  name: string;
  id: string;
  options: { id: string; label: string }[];
  value: string;
  topLabel?: string;
}) {
  return (
    <select id={id} name={name} defaultValue={value}>
      <option value="">{topLabel}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export async function ResearchSection({
  actor,
  bookId,
  sel,
}: {
  actor: Actor;
  bookId: string;
  sel?: string;
}) {
  const index = await getResearchIndex(actor, bookId);
  const href = (s?: string) => libHref(bookId, "research", { sel: s });
  const selFolder = sel?.startsWith("folder:")
    ? index.folders.find((f) => `folder:${f.id}` === sel)
    : undefined;
  const selDocItem = index.docs.find((d) => d.id === sel);
  const doc = selDocItem ? await getDoc(actor, bookId, selDocItem.id) : undefined;
  const options = folderOptions(index.folders);
  // New documents, folders and uploads go into the folder in view.
  const here = selFolder?.id ?? doc?.folderId ?? "";
  const hereName = here
    ? pathOf(index.folders, here)
        .map((f) => f.name)
        .join(" / ")
    : "";

  const tree = (parentId: string | null, depth: number) => {
    const folders = index.folders
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));
    const docs = index.docs.filter((d) => d.folderId === parentId);
    if (folders.length === 0 && docs.length === 0) return null;
    return (
      <ul className="p-tree" data-depth={depth}>
        {folders.map((f) => (
          <li key={f.id}>
            <Link
              href={href(`folder:${f.id}`)}
              className="p-folder"
              aria-current={selFolder?.id === f.id ? "true" : undefined}
              scroll={false}
            >
              {f.name}/
            </Link>
            {tree(f.id, depth + 1)}
          </li>
        ))}
        {docs.map((d) => (
          <li key={d.id}>
            <Link
              href={href(d.id)}
              aria-current={d.id === doc?.id ? "true" : undefined}
              scroll={false}
            >
              <span className="p-title">{d.title}</span>
              {d.kind !== "md" && <span className="chip">{KIND_LABEL[d.kind]}</span>}
            </Link>
          </li>
        ))}
      </ul>
    );
  };

  const empty = index.docs.length === 0 && index.folders.length === 0;
  const panel = (
    <>
      <PanelHead
        title="Research"
        id="research-panel-title"
        extra={<span className="pid">{index.docs.length}</span>}
      />
      <nav aria-labelledby="research-panel-title" className="p-nav">
        {empty ? <p className="p-empty">No documents yet.</p> : tree(null, 0)}
      </nav>
      <hr className="p-sep" />
      {hereName && (
        <p className="hint">
          New items go into <span className="mono">{hereName}/</span>
        </p>
      )}
      <PanelNew title="New document" open={empty}>
        <ActionForm
          action={createDocAction}
          hidden={{ bookId, folderId: here }}
          submit="Create document"
          label="New document"
        >
          <div className="field">
            <label htmlFor="new-doc-title">Title</label>
            <input id="new-doc-title" name="title" required maxLength={200} />
          </div>
        </ActionForm>
      </PanelNew>
      <PanelNew title="Upload a PDF or image">
        <UploadForm bookId={bookId} folderId={here} accept={ACCEPT} hint={UPLOAD_TYPES_HINT} />
      </PanelNew>
      <PanelNew title="New folder">
        <ActionForm
          action={saveFolderAction}
          hidden={{ bookId, parentId: here }}
          submit="Create folder"
          okText="Folder created."
          label="New folder"
        >
          <div className="field">
            <label htmlFor="new-folder-name">Name</label>
            <input id="new-folder-name" name="name" required maxLength={80} />
          </div>
        </ActionForm>
      </PanelNew>
    </>
  );

  return (
    <LibraryShell bookId={bookId} section="research" panel={panel}>
      {doc ? (
        <DocMain
          bookId={bookId}
          doc={doc}
          truthLabels={index.truthLabels}
          path={pathOf(index.folders, doc.folderId)}
          options={options}
          backHref={href()}
        />
      ) : selFolder ? (
        <>
          <div className="eyebrow">Research · folder</div>
          <h1>{selFolder.name}</h1>
          <div className="meta">
            <span className="mono">
              {pathOf(index.folders, selFolder.id)
                .map((f) => f.name)
                .join(" / ")}
              /
            </span>
            <span>
              {plural(index.docs.filter((d) => d.folderId === selFolder.id).length, "document")}{" "}
              here
            </span>
          </div>
          <div className="card stack" style={{ marginTop: 16 }}>
            <ActionForm
              key={selFolder.id}
              action={saveFolderAction}
              hidden={{ bookId, id: selFolder.id }}
              submit="Rename"
              label="Rename folder"
            >
              <div className="field">
                <label htmlFor="folder-name">Name</label>
                <input
                  id="folder-name"
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={selFolder.name}
                />
              </div>
            </ActionForm>
            <div className="row">
              <ItemButton
                bookId={bookId}
                op="folder.remove"
                id={selFolder.id}
                label={`Delete folder ${selFolder.name}`}
              >
                Delete folder
              </ItemButton>
            </div>
            <p className="hint">Only an empty folder can be deleted.</p>
          </div>
        </>
      ) : (
        <>
          <div className="eyebrow">Library</div>
          <h1>Research</h1>
          <div className="meta">
            <span>{plural(index.docs.length, "document")}</span>
            <span>{plural(index.folders.length, "folder")}</span>
          </div>
          <p className="notice" style={{ marginTop: 16 }}>
            {empty
              ? "Your research lives here: written notes with headings, tables and links, and uploaded PDFs and images. Start with a document or an upload in the panel."
              : "Select a document or a folder in the panel."}
          </p>
        </>
      )}
    </LibraryShell>
  );
}

function DocMain({
  bookId,
  doc,
  truthLabels,
  path,
  options,
  backHref,
}: {
  bookId: string;
  doc: DocView;
  truthLabels: string[];
  path: FolderView[];
  options: { id: string; label: string }[];
  backHref: string;
}) {
  const fileUrl = `/api/books/${bookId}/files/${doc.id}`;
  const labels =
    doc.truthLabel && !truthLabels.includes(doc.truthLabel)
      ? [doc.truthLabel, ...truthLabels]
      : truthLabels;
  return (
    <>
      <div className="eyebrow">
        Research{path.length > 0 && ` · ${path.map((f) => f.name).join(" / ")}`}
      </div>
      <h1>{doc.title}</h1>
      <div className="meta">
        <span className="chip">{KIND_LABEL[doc.kind]}</span>
        <TruthChip label={doc.truthLabel} inList={doc.labelInList} />
        {doc.fileName && <span className="mono">{doc.fileName}</span>}
        {doc.sizeBytes !== null && <span>{formatBytes(doc.sizeBytes)}</span>}
      </div>

      <details className="card" style={{ marginTop: 16 }}>
        <summary>Title, truth label and folder</summary>
        <ActionForm
          key={doc.id}
          action={updateDocMetaAction}
          hidden={{ bookId, id: doc.id }}
          submit="Save"
          label="Document details"
        >
          <div className="field">
            <label htmlFor="doc-title">Title</label>
            <input id="doc-title" name="title" required maxLength={200} defaultValue={doc.title} />
          </div>
          <div className="fields-row">
            <div className="field">
              <label htmlFor="doc-label">Truth label</label>
              <select id="doc-label" name="truthLabel" defaultValue={doc.truthLabel ?? ""}>
                <option value="">(none)</option>
                {labels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                    {l === doc.truthLabel && !doc.labelInList ? " (no longer in the list)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="doc-folder">Folder</label>
              <FolderSelect
                id="doc-folder"
                name="folderId"
                options={options}
                value={doc.folderId ?? ""}
              />
            </div>
          </div>
        </ActionForm>
      </details>

      {doc.kind === "md" && doc.body && (
        <div className="doc" style={{ marginTop: 16 }}>
          <AutosaveDoc
            key={doc.id}
            docKey={`research:${doc.id}`}
            initial={doc.body}
            version={doc.version}
            save={saveDocBodyAction.bind(null, bookId, doc.id)}
            label={doc.title}
            nodes="library"
            idPrefix="research-doc"
            minHeight="24rem"
          />
        </div>
      )}
      {doc.kind === "pdf" && (
        <div className="preview" style={{ marginTop: 16 }}>
          <iframe src={fileUrl} title={`PDF: ${doc.title}`} className="pdf-frame" />
        </div>
      )}
      {doc.kind === "image" && (
        <div className="preview" style={{ marginTop: 16 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- an owner-only file, not an optimisable asset */}
          <img src={fileUrl} alt={doc.title} className="preview-img" />
        </div>
      )}
      {doc.kind !== "md" && (
        <div className="row" style={{ marginTop: 8 }}>
          <a className="btn" href={fileUrl} target="_blank" rel="noopener">
            Open in a new tab
          </a>
          <a className="btn" href={`${fileUrl}?download=1`}>
            Download
          </a>
        </div>
      )}

      <section className="plan-sec" aria-labelledby="cited-by">
        <header>
          <h2 id="cited-by">
            Cited by <span className="count">{doc.citedBy.length}</span>
          </h2>
        </header>
        {doc.citedBy.length === 0 ? (
          <p className="p-empty">No chapter plan cites this document yet.</p>
        ) : (
          <ul className="plain-list">
            {doc.citedBy.map((c) => (
              <li key={c.chapterId} className="pid">
                {c.code}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="row" style={{ marginTop: 24 }}>
        <ItemButton bookId={bookId} op="doc.remove" id={doc.id} label={`Delete ${doc.title}`}>
          Delete document
        </ItemButton>
        <Link href={backHref} className="btn" scroll={false}>
          Done
        </Link>
      </div>
    </>
  );
}
