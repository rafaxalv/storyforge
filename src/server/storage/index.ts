import { getEnv } from "../env";
import { log } from "../log";
import { processSingleton, setProcessSingleton } from "../singleton";
import { fsStorage } from "./fs-driver";
import { s3Storage } from "./s3-driver";
import type { Storage } from "./types";

export type { Storage, StoredObject } from "./types";

/**
 * The process's storage, chosen by STORAGE_DRIVER. Every call is logged at debug level
 * with the driver, the key's kind and timing (never file names or content).
 */
export function getStorage(): Storage {
  return processSingleton("storage", () => {
    const env = getEnv();
    const inner =
      env.STORAGE_DRIVER === "s3"
        ? s3Storage({
            endpoint: env.S3_ENDPOINT,
            region: env.S3_REGION,
            bucket: env.S3_BUCKET ?? "",
            accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
            secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
            forcePathStyle: env.S3_FORCE_PATH_STYLE,
          })
        : fsStorage(env.STORAGE_DIR);
    return logged(inner);
  });
}

/** Test helper: forget the storage so the next call reads the env again. */
export function resetStorageForTests(): void {
  setProcessSingleton("storage", undefined);
}

const keyKind = (key: string) => key.replace(/[0-9a-f-]{36}/g, "…").replace(/^u\/[^/]+/, "u/…");

function logged(s: Storage): Storage {
  const logger = () => log("storage");
  const wrap =
    <A extends unknown[], R>(op: string, fn: (...a: A) => Promise<R>, extra?: (r: R) => object) =>
    async (...args: A): Promise<R> => {
      const started = performance.now();
      try {
        const r = await fn(...args);
        logger().debug(
          {
            event: `storage.${op}`,
            driver: s.driver,
            key: keyKind(String(args[0])),
            ms: Math.round(performance.now() - started),
            ...(extra?.(r) ?? {}),
          },
          "storage",
        );
        return r;
      } catch (err) {
        logger().error(
          {
            event: "storage.error",
            op,
            driver: s.driver,
            code: (err as { name?: string }).name ?? "Error",
          },
          "storage call failed",
        );
        throw err;
      }
    };
  return {
    driver: s.driver,
    put: wrap("put", s.put.bind(s)),
    get: wrap("get", s.get.bind(s), (r) => ({ found: r !== null, bytes: r?.size })),
    delete: wrap("delete", s.delete.bind(s)),
    list: wrap("list", s.list.bind(s), (r) => ({ count: r.length })),
    deletePrefix: wrap("deletePrefix", s.deletePrefix.bind(s), (r) => ({ deleted: r })),
  };
}
