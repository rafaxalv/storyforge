import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";

/** The S3-compatible test server (docker-compose `s3`, or the one CI starts). */
export const S3_TEST_ENDPOINT = process.env.S3_TEST_ENDPOINT ?? "http://127.0.0.1:8333";

/** Test-only settings for the s3 driver against that server (it accepts any credentials). */
export function s3TestConfig(bucket: string) {
  return {
    endpoint: S3_TEST_ENDPOINT,
    region: "us-east-1",
    bucket,
    accessKeyId: "test-only",
    secretAccessKey: "test-only-secret",
    forcePathStyle: true,
  };
}

/** Creates the bucket if it doesn't exist yet. */
export async function ensureTestBucket(bucket: string): Promise<void> {
  const c = s3TestConfig(bucket);
  const client = new S3Client({
    region: c.region,
    endpoint: c.endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
  });
  try {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name !== "BucketAlreadyOwnedByYou" && name !== "BucketAlreadyExists") throw err;
  } finally {
    client.destroy();
  }
}
