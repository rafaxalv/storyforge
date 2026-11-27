import { describe, expect, it } from "vitest";
import {
  PARAGRAPH_ID,
  SCENARIO_KEY,
  SLUG_KEY,
  VOICE_CODE,
  suggestKey,
  ID_SCHEME_COWRITER_V1,
  chapterKind,
  isChapterCode,
  suggestNextCode,
} from "@/shared/id-scheme";

describe("book-structure: Chapter codes follow the scheme", () => {
  it.each(["00", "01", "42", "98", "99", "INT", "INT1", "INT9"])("accepts %s", (code) => {
    expect(isChapterCode(code)).toBe(true);
  });

  it.each(["1", "100", "INT10", "INT0", "int", "A1", "", " 01", "01 ", "0１"])(
    "rejects %j",
    (code) => {
      expect(isChapterCode(code)).toBe(false);
    },
  );

  it("names the kind of each code", () => {
    expect(chapterKind("00")).toBe("prologue");
    expect(chapterKind("99")).toBe("epilogue");
    expect(chapterKind("INT2")).toBe("interlude");
    expect(chapterKind("07")).toBe("chapter");
  });

  it("Suggested code: lowest unused regular code", () => {
    expect(suggestNextCode(["01", "02", "04"])).toBe("03");
    expect(suggestNextCode([])).toBe("01");
    expect(suggestNextCode(["00", "99", "INT", "01"])).toBe("02");
    const all = Array.from({ length: 98 }, (_, i) => String(i + 1).padStart(2, "0"));
    expect(suggestNextCode(all)).toBeNull();
  });
});

describe("book-profile: Scheme shown", () => {
  it("has the cowriter examples", () => {
    expect(ID_SCHEME_COWRITER_V1.examples).toEqual(["03.014", "00.001", "INT.002", "03.014a"]);
  });
});

describe("library ids and keys", () => {
  it.each(["03.014", "00.001", "99.120", "INT.002", "INT3.010", "03.014a"])(
    "paragraph id %s is valid",
    (id) => expect(PARAGRAPH_ID.test(id)).toBe(true),
  );
  it.each(["3.14", "03-014", "03.14", "03.0141", "INT10.001", "03.014A", "int.002", ""])(
    "paragraph id %j is refused",
    (id) => expect(PARAGRAPH_ID.test(id)).toBe(false),
  );
  it("voice codes", () => {
    for (const ok of [
      "CHAR-LUZIA-SPEECH",
      "NARR-MAIN",
      "BASE-SPEECH-AFRICAN-BORN",
      "AUTHOR-MAIN",
      "NARR-DOSTO-1",
    ])
      expect(VOICE_CODE.test(ok)).toBe(true);
    for (const bad of ["luzia speech", "CHAR--X", "-X", "X-", "CHAR_LUZIA", "1CHAR"])
      expect(VOICE_CODE.test(bad)).toBe(false);
  });
  it("scenario keys", () => {
    for (const ok of [
      "cachoeira",
      "cachoeira--1868-1877",
      "curuzu-curupaiti--1866",
      "00-colour-script",
    ])
      expect(SCENARIO_KEY.test(ok)).toBe(true);
    for (const bad of ["Cachoeira 1868", "cachoeira---1868", "a--b--c", "-a", "a-", "cachoeira--"])
      expect(SCENARIO_KEY.test(bad)).toBe(false);
  });
  it("slug keys", () => {
    for (const ok of ["quay", "capitao-do-mato", "acosta-nu", "a1"])
      expect(SLUG_KEY.test(ok)).toBe(true);
    for (const bad of ["capitão", "a--b", "A", "a_b", ""]) expect(SLUG_KEY.test(bad)).toBe(false);
  });
  it("suggests keys from words", () => {
    expect(suggestKey("Sinhô / Sinhá")).toBe("sinho-sinha");
    expect(suggestKey("capitão do mato")).toBe("capitao-do-mato");
    expect(suggestKey("vôte!")).toBe("vote");
    expect(suggestKey("Acosta Ñu")).toBe("acosta-nu");
    expect(suggestKey("  Esta é uma casa séria  ")).toBe("esta-e-uma-casa-seria");
  });
});
