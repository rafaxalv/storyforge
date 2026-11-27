import { z } from "zod";

const Id = z.uuid();
const UserId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/** Every key is built from ids only: u/<userId>/b/<bookId>/research/<docId>. */
export const KEY_PATTERN =
  /^u\/[A-Za-z0-9_-]{1,64}(?:\/b\/[0-9a-f-]{36}(?:\/research\/[0-9a-f-]{36})?)?\/?$/;

export function userPrefix(userId: string): string {
  return `u/${UserId.parse(userId)}/`;
}

export function bookPrefix(userId: string, bookId: string): string {
  return `${userPrefix(userId)}b/${Id.parse(bookId)}/`;
}

export function researchKey(userId: string, bookId: string, docId: string): string {
  return `${bookPrefix(userId, bookId)}research/${Id.parse(docId)}`;
}

/** The research document id a key points at, or null for any other key. */
export function docIdOfKey(key: string): string | null {
  const m = /^u\/[A-Za-z0-9_-]{1,64}\/b\/[0-9a-f-]{36}\/research\/([0-9a-f-]{36})$/.exec(key);
  return m?.[1] ?? null;
}

/** Every stored file sits under this; only `list` accepts it (the orphan sweep). */
export const ROOT_PREFIX = "u/";

/** Like assertKey, but also accepts ROOT_PREFIX: for listing only, never for deleting. */
export function assertListPrefix(prefix: string): void {
  if (prefix !== ROOT_PREFIX) assertKey(prefix);
}

/** Throws unless the key (or prefix) has the shape keys.ts builds. */
export function assertKey(key: string): void {
  if (!KEY_PATTERN.test(key)) throw new Error("invalid storage key");
}
