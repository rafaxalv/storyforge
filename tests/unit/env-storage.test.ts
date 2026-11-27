import { describe, expect, it } from "vitest";
import { EnvError, parseEnv } from "@/server/env";
import { REDACT_PATHS } from "@/server/log";

const base = {
  DATABASE_URL: "postgres://u:p@localhost:5432/db",
  BETTER_AUTH_SECRET: "x".repeat(40),
};
const prod = {
  ...base,
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://storyforge.example",
  EMAIL_TRANSPORT: "smtp",
  SMTP_URL: "smtps://mail.example",
};
const s3 = {
  STORAGE_DRIVER: "s3",
  S3_BUCKET: "books",
  S3_ACCESS_KEY_ID: "id",
  S3_SECRET_ACCESS_KEY: "secret",
};

function failing(env: Record<string, string>): string[] {
  try {
    parseEnv(env);
    return [];
  } catch (err) {
    if (err instanceof EnvError) return err.variables;
    throw err;
  }
}

describe("storage environment", () => {
  it("defaults to the fs driver outside production", () => {
    const env = parseEnv(base);
    expect(env.STORAGE_DRIVER).toBe("fs");
    expect(env.UPLOAD_QUOTA_MB).toBe(1024);
  });

  it("refuses the fs driver in production", () => {
    expect(failing(prod)).toEqual(["STORAGE_DRIVER"]);
    expect(failing({ ...prod, ...s3 })).toEqual([]);
  });

  it("requires bucket and keys for the s3 driver", () => {
    expect(failing({ ...base, STORAGE_DRIVER: "s3" }).sort()).toEqual([
      "S3_ACCESS_KEY_ID",
      "S3_BUCKET",
      "S3_SECRET_ACCESS_KEY",
    ]);
    expect(parseEnv({ ...base, ...s3, S3_FORCE_PATH_STYLE: "true" }).S3_FORCE_PATH_STYLE).toBe(
      true,
    );
  });

  it("redacts the S3 secret in logs", () => {
    expect(REDACT_PATHS).toContain("*.S3_SECRET_ACCESS_KEY");
  });
});
