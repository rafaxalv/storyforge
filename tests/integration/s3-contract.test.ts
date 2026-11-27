import { beforeAll, describe, expect, it } from "vitest";
import { bookPrefix, researchKey, userPrefix } from "@/server/storage/keys";
import { s3Storage } from "@/server/storage/s3-driver";
import { ensureTestBucket, s3TestConfig } from "../s3-test";

const BUCKET = "storyforge-contract";
const enabled = Boolean(process.env.S3_TEST_ENDPOINT);

/**
 * The s3 driver against a real S3-compatible server. Runs when S3_TEST_ENDPOINT is set
 * (CI starts one; locally `docker-compose up -d s3` and S3_TEST_ENDPOINT=http://127.0.0.1:8333).
 */
describe.runIf(enabled)("s3 driver contract", () => {
  beforeAll(() => ensureTestBucket(BUCKET));

  it("puts, gets, lists, deletes and deletes by prefix", async () => {
    const s = s3Storage(s3TestConfig(BUCKET));
    const user = `u${Date.now()}`;
    const book = crypto.randomUUID();
    const keys = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()].map((d) =>
      researchKey(user, book, d),
    );
    for (const k of keys) await s.put(k, new TextEncoder().encode("%PDF-1.7"), "application/pdf");

    const got = await s.get(keys[0] ?? "");
    expect(got).toMatchObject({ size: 8, contentType: "application/pdf" });
    const chunks: Buffer[] = [];
    for await (const c of got?.body ?? []) chunks.push(Buffer.from(c as Uint8Array));
    expect(Buffer.concat(chunks).toString()).toBe("%PDF-1.7");

    expect(await s.get(researchKey(user, book, crypto.randomUUID()))).toBeNull();
    const sorted = [...keys].sort();
    expect(await s.list(userPrefix(user))).toEqual(sorted);
    expect(await s.list(userPrefix(user), { after: sorted[0], limit: 1 })).toEqual([sorted[1]]);

    await s.delete(keys[0] ?? "");
    await s.delete(keys[0] ?? ""); // deleting twice is fine
    expect(await s.list(userPrefix(user))).toHaveLength(2);
    expect(await s.deletePrefix(bookPrefix(user, book))).toBe(2);
    expect(await s.list(userPrefix(user))).toEqual([]);
    s.client.destroy();
  });
});
