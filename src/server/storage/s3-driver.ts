import { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { assertKey, assertListPrefix } from "./keys";
import type { Storage, StoredObject } from "./types";

export interface S3Config {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

/** Any S3-compatible bucket (production). The bucket stays private: files go out only through the app. */
export function s3Storage(cfg: S3Config): Storage & { client: S3Client; bucket: string } {
  const client = new S3Client({
    region: cfg.region,
    endpoint: cfg.endpoint,
    forcePathStyle: cfg.forcePathStyle,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
  });
  const Bucket = cfg.bucket;

  async function listPage(prefix: string, after?: string, limit = 1000): Promise<string[]> {
    const out = await client.send(
      new ListObjectsV2Command({ Bucket, Prefix: prefix, StartAfter: after, MaxKeys: limit }),
    );
    return (out.Contents ?? []).map((o) => o.Key ?? "").filter(Boolean);
  }

  return {
    driver: "s3",
    client,
    bucket: Bucket,
    async put(key, bytes, contentType) {
      assertKey(key);
      await client.send(
        new PutObjectCommand({ Bucket, Key: key, Body: bytes, ContentType: contentType }),
      );
    },
    async get(key): Promise<StoredObject | null> {
      assertKey(key);
      try {
        const out = await client.send(new GetObjectCommand({ Bucket, Key: key }));
        if (!out.Body) return null;
        return {
          body:
            out.Body instanceof Readable
              ? out.Body
              : Readable.fromWeb(out.Body.transformToWebStream() as never),
          size: out.ContentLength ?? 0,
          contentType: out.ContentType ?? "application/octet-stream",
        };
      } catch (err) {
        if (err instanceof NoSuchKey || (err as { name?: string }).name === "NoSuchKey")
          return null;
        throw err;
      }
    },
    async delete(key) {
      assertKey(key);
      await client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    },
    async list(prefix, opts = {}) {
      assertListPrefix(prefix);
      return listPage(prefix, opts.after, opts.limit ?? 1000);
    },
    async deletePrefix(prefix) {
      assertKey(prefix);
      let removed = 0;
      for (;;) {
        const keys = await listPage(prefix);
        if (keys.length === 0) return removed;
        await client.send(
          new DeleteObjectsCommand({
            Bucket,
            Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
          }),
        );
        removed += keys.length;
      }
    },
  };
}
