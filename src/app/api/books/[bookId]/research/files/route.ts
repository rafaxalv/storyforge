import { ZodError } from "zod";
import { getActor, withActorResponse } from "@/server/auth/actor";
import { BookValidationError, ownedBook } from "@/server/books/core";
import { libraryLog } from "@/server/library/log";
import { StorageFailed, UploadRefused, uploadResearchFile } from "@/server/library/uploads";
import { MAX_UPLOAD_BYTES, UPLOAD_TYPES_HINT } from "@/server/storage/sniff";

export const dynamic = "force-dynamic";

const STATUS = { type: 415, size: 413, quota: 507, rate: 429 } as const;

const json = (body: object, status: number) => Response.json(body, { status });

/**
 * Upload a research file (multipart: `file`, optional `folderId` and `title`). Checks run
 * in order: session, book ownership, declared size (before reading the body), then the
 * domain's checks on the bytes (type by content, size per type, quota, rate).
 * A browser form post without JavaScript gets a redirect back to the document.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ bookId: string }> },
): Promise<Response> {
  return withActorResponse(async () => {
    const { bookId } = await params;
    const actor = await getActor(undefined, "library.upload");
    const owned = await ownedBook(actor, bookId, "library.upload");
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (declared > MAX_UPLOAD_BYTES + 64 * 1024) {
      libraryLog().warn(
        {
          event: "research.upload.refused",
          userId: actor.userId,
          bookId: owned.id,
          reason: "size",
          bytes: declared,
        },
        "upload refused",
      );
      return json({ error: `The file is too large: ${UPLOAD_TYPES_HINT}.` }, 413);
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json({ error: "Send the file as a form upload." }, 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Choose a file to upload." }, 400);
    const field = (name: string) => {
      const v = form.get(name);
      return typeof v === "string" ? v : undefined;
    };
    try {
      const { id } = await uploadResearchFile(actor, owned.id, {
        bytes: new Uint8Array(await file.arrayBuffer()),
        fileName: file.name,
        folderId: field("folderId"),
        title: field("title"),
      });
      if ((request.headers.get("accept") ?? "").includes("text/html"))
        return Response.redirect(
          new URL(`/books/${owned.id}/library/research?sel=${id}`, request.url),
          303,
        );
      return json({ id }, 201);
    } catch (err) {
      if (err instanceof UploadRefused)
        return json({ error: err.message, reason: err.reason }, STATUS[err.reason]);
      if (err instanceof StorageFailed) return json({ error: err.message }, 502);
      if (err instanceof BookValidationError)
        return json({ error: err.message, field: err.field }, 400);
      if (err instanceof ZodError)
        return json({ error: err.issues[0]?.message ?? "Invalid upload" }, 400);
      throw err;
    }
  });
}
