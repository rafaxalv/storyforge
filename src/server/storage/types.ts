import type { Readable } from "node:stream";

/** What a stored object reads back as. */
export interface StoredObject {
  body: Readable;
  size: number;
  contentType: string;
}

/**
 * Where uploaded files live. Keys come only from ids (see keys.ts), never from names a
 * user typed. Two drivers: `fs` (development, tests) and `s3` (production).
 */
export interface Storage {
  readonly driver: "fs" | "s3";
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** The object, or null when there is none. */
  get(key: string): Promise<StoredObject | null>;
  /** Removes the object; removing a missing object is not an error. */
  delete(key: string): Promise<void>;
  /** Keys under a prefix, in pages; `after` continues from the last key of the previous page. */
  list(prefix: string, opts?: { after?: string; limit?: number }): Promise<string[]>;
  /** Removes every object under a prefix; returns how many were removed. */
  deletePrefix(prefix: string): Promise<number>;
}
