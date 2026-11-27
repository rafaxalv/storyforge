import { Readable } from "node:stream";
import { getActor, withActorResponse } from "@/server/auth/actor";
import { readResearchFile } from "@/server/library/uploads";
import { contentDisposition } from "@/server/storage/sniff";

export const dynamic = "force-dynamic";

/**
 * An uploaded research file, for the book's owner only (anyone else: 404). Served with its
 * sniffed type, `nosniff`, `no-store`, a locked-down CSP for images and a safe file name.
 * `?download=1` asks the browser to save it.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ bookId: string; docId: string }> },
): Promise<Response> {
  return withActorResponse(async () => {
    const { bookId, docId } = await params;
    const actor = await getActor(undefined, "library.file.read");
    const file = await readResearchFile(actor, bookId, docId);
    if (!file) return Response.json({ error: "Not found" }, { status: 404 });
    const download = new URL(request.url).searchParams.get("download") === "1";
    const headers = new Headers({
      "Content-Type": file.contentType,
      "Content-Length": String(file.object.size),
      "Content-Disposition": contentDisposition(file.fileName, download ? "attachment" : "inline"),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    // Images get a CSP that runs nothing; PDFs need the browser's own viewer, which a
    // sandbox CSP would block. Only the file's owner ever receives it.
    if (file.contentType.startsWith("image/"))
      headers.set(
        "Content-Security-Policy",
        "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      );
    return new Response(Readable.toWeb(file.object.body) as ReadableStream, {
      status: 200,
      headers,
    });
  });
}
