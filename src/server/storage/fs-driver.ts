import { createReadStream } from "node:fs";
import { mkdir, readdir, rm, stat, writeFile, readFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { assertKey, assertListPrefix } from "./keys";
import type { Storage, StoredObject } from "./types";

/**
 * Files on this machine, under one directory (development and tests). Each object is a
 * file at its key, with its content type in a `.type` file beside it. Keys are checked
 * against the id-only key shape and the resolved path must stay inside the directory.
 */
export function fsStorage(rootDir: string): Storage {
  const root = resolve(rootDir);
  const pathOf = (key: string, check: (k: string) => void = assertKey) => {
    check(key);
    const p = resolve(root, key);
    if (p !== root && !p.startsWith(root + sep)) throw new Error("invalid storage key");
    return p;
  };

  async function walk(dir: string): Promise<string[]> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const out: string[] = [];
    for (const e of entries) {
      const p = join(dir, e.name);
      if (e.isDirectory()) out.push(...(await walk(p)));
      else if (!e.name.endsWith(".type")) out.push(relative(root, p).split(sep).join("/"));
    }
    return out;
  }

  return {
    driver: "fs",
    async put(key, bytes, contentType) {
      const p = pathOf(key);
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, bytes);
      await writeFile(`${p}.type`, contentType);
    },
    async get(key): Promise<StoredObject | null> {
      const p = pathOf(key);
      try {
        const s = await stat(p);
        const contentType =
          (await readFile(`${p}.type`, "utf8").catch(() => "")) || "application/octet-stream";
        return { body: createReadStream(p), size: s.size, contentType };
      } catch {
        return null;
      }
    },
    async delete(key) {
      const p = pathOf(key);
      await rm(p, { force: true });
      await rm(`${p}.type`, { force: true });
    },
    async list(prefix, opts = {}) {
      const p = pathOf(prefix, assertListPrefix);
      const all = (await walk(p)).sort();
      const after = opts.after;
      const rest = after ? all.filter((k) => k > after) : all;
      return rest.slice(0, opts.limit ?? 1000);
    },
    async deletePrefix(prefix) {
      const p = pathOf(prefix);
      const n = (await walk(p)).length;
      await rm(p, { recursive: true, force: true });
      return n;
    },
  };
}
