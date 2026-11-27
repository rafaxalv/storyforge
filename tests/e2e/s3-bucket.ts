import { ensureTestBucket } from "../s3-test";

export const E2E_BUCKET = "storyforge-e2e";

/** Playwright global setup: the e2e server stores files in this bucket. */
export default async function setup(): Promise<void> {
  try {
    await ensureTestBucket(E2E_BUCKET);
  } catch {
    throw new Error(
      "E2E needs the S3-compatible test server. Start it with `docker-compose up -d s3` (see doc/README.md).",
    );
  }
}
