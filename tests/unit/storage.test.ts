import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { fsStorage } from "@/server/storage/fs-driver";
import {
  ROOT_PREFIX,
  assertKey,
  bookPrefix,
  docIdOfKey,
  researchKey,
  userPrefix,
} from "@/server/storage/keys";
import {
  cleanFileName,
  contentDisposition,
  sniff,
  titleFromFileName,
} from "@/server/storage/sniff";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)),
  );

describe("research-library: Wrong type (content sniffing)", () => {
  it.each([
    ["pdf", bytes("%PDF-1.7\n%âãÏÓ")],
    ["jpeg", bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16], "JFIF")],
    ["png", bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
    ["webp", bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 ")],
    ["gif", bytes("GIF89a", [1, 0])],
    ["gif", bytes("GIF87a", [1, 0])],
  ])("recognises %s", (type, b) => expect(sniff(b)).toBe(type));

  it.each([
    ["SVG", bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ["SVG with XML header", bytes('<?xml version="1.0"?><svg/>')],
    ["HTML renamed to .pdf", bytes("<!doctype html><script>alert(1)</script>")],
    ["HTML with a PDF word inside", bytes("<html>%PDF-1.7</html>")],
    ["Windows executable", bytes("MZ", [0x90, 0, 3, 0])],
    ["ELF executable", bytes([0x7f], "ELF")],
    ["RIFF that is not WebP", bytes("RIFF", [1, 2, 3, 4], "WAVEfmt ")],
    ["empty", bytes()],
    ["short PDF prefix", bytes("%PD")],
  ])("refuses %s", (_name, b) => expect(sniff(b)).toBeNull());
});

describe("file names", () => {
  it("cleans names: no paths or control characters, at most 200 characters", () => {
    expect(cleanFileName("../../etc/passwd")).toBe("passwd");
    expect(cleanFileName("C:\\Users\\x\\borba-garajo-8.pdf")).toBe("borba-garajo-8.pdf");
    expect(cleanFileName("a\u0000b\nc.pdf")).toBe("abc.pdf");
    expect(cleanFileName("x".repeat(300) + ".pdf")).toHaveLength(200);
    expect(cleanFileName("   ")).toBe("file");
    expect(titleFromFileName("borba-garajo-8.pdf")).toBe("borba-garajo-8");
    expect(titleFromFileName("Dados gerais.final.jpeg")).toBe("Dados gerais.final");
  });

  it("builds a safe Content-Disposition with a UTF-8 name", () => {
    expect(contentDisposition('São "Félix"; x.pdf', "inline")).toBe(
      `inline; filename="Sao _Felix__ x.pdf"; filename*=UTF-8''S%C3%A3o%20%22F%C3%A9lix%22%3B%20x.pdf`,
    );
    expect(contentDisposition("a\r\nSet-Cookie: x=1.pdf", "attachment")).not.toMatch(/[\r\n]/);
  });
});

describe("storage keys are built from ids only", () => {
  const u = "user_123";
  const b = "6f1c2c1e-1111-4222-8333-444455556666";
  const d = "7a2b3c4d-1111-4222-8333-444455556666";
  it("builds and reads keys", () => {
    expect(userPrefix(u)).toBe("u/user_123/");
    expect(bookPrefix(u, b)).toBe(`u/user_123/b/${b}/`);
    expect(researchKey(u, b, d)).toBe(`u/user_123/b/${b}/research/${d}`);
    expect(docIdOfKey(researchKey(u, b, d))).toBe(d);
    expect(docIdOfKey(`u/user_123/b/${b}/other/${d}`)).toBeNull();
  });
  it.each([
    "../x",
    "u/../../etc",
    "u/a/b/not-a-uuid/research/x",
    "/abs",
    "u/a b/",
    "u/x/b/" + b + "/research/" + d + "/../..",
  ])("refuses %j", (key) => expect(() => assertKey(key)).toThrow());
  it("refuses ids that are not ids", () => {
    expect(() => bookPrefix(u, "../../x")).toThrow();
    expect(() => userPrefix("a/b")).toThrow();
  });
});

describe("fs driver", () => {
  let dir = "";
  afterAll(() => rm(dir, { recursive: true, force: true }));
  it("puts, gets, lists, deletes, deletes by prefix", async () => {
    dir = await mkdtemp(join(tmpdir(), "sf-storage-"));
    const s = fsStorage(dir);
    const b = "6f1c2c1e-1111-4222-8333-444455556666";
    const k1 = researchKey("u1", b, "7a2b3c4d-1111-4222-8333-444455556661");
    const k2 = researchKey("u1", b, "7a2b3c4d-1111-4222-8333-444455556662");
    await s.put(k1, bytes("%PDF-1"), "application/pdf");
    await s.put(k2, bytes("GIF89a"), "image/gif");
    const got = await s.get(k1);
    expect(got).toMatchObject({ size: 6, contentType: "application/pdf" });
    got?.body.destroy();
    expect(await readFile(join(dir, k2), "utf8")).toBe("GIF89a");
    expect(await s.list(userPrefix("u1"))).toEqual([k1, k2].sort());
    expect(await s.list(ROOT_PREFIX)).toEqual([k1, k2].sort());
    await expect(s.deletePrefix(ROOT_PREFIX)).rejects.toThrow("invalid storage key");
    await expect(s.list("u")).rejects.toThrow("invalid storage key");
    expect(await s.list(userPrefix("u1"), { after: [k1, k2].sort()[0], limit: 5 })).toEqual([
      [k1, k2].sort()[1],
    ]);
    await s.delete(k1);
    expect(await s.get(k1)).toBeNull();
    await s.delete(k1); // deleting twice is fine
    expect(await s.deletePrefix(bookPrefix("u1", b))).toBe(1);
    expect(await s.list(userPrefix("u1"))).toEqual([]);
  });
});
