/**
 * The paragraph-ID scheme (cowriter's): chapter code, a dot, a three-digit row, and a
 * letter suffix for insertions (`03.014`, `03.014a`). Chapter codes are two digits
 * (`01`–`98` regular, `00` prologue, `99` epilogue) or interludes (`INT`, `INT1`–`INT9`).
 * Shared by the server (validation) and the forms (hints). Paragraph ids arrive in E06.
 */

export const ID_SCHEMES = ["cowriter-v1"] as const;
export type IdScheme = (typeof ID_SCHEMES)[number];

export const ID_SCHEME_COWRITER_V1 = {
  id: "cowriter-v1",
  name: "cowriter",
  description:
    "Chapter code, a dot and a three-digit row; prologue 00, epilogue 99, interludes INT to INT9; a letter suffix marks an insertion.",
  examples: ["03.014", "00.001", "INT.002", "03.014a"],
} as const;

/** Source of the chapter-code pattern, usable in an HTML `pattern` attribute. */
export const CHAPTER_CODE_PATTERN = "\\d{2}|INT[1-9]?";
export const CHAPTER_CODE = new RegExp(`^(?:${CHAPTER_CODE_PATTERN})$`);
export const CHAPTER_CODE_HINT = "Two digits (01–98), 00 prologue, 99 epilogue, or INT, INT1–INT9";

export type ChapterKind = "chapter" | "prologue" | "epilogue" | "interlude";

export function isChapterCode(code: string): boolean {
  return CHAPTER_CODE.test(code);
}

export function chapterKind(code: string): ChapterKind {
  if (code === "00") return "prologue";
  if (code === "99") return "epilogue";
  if (code.startsWith("INT")) return "interlude";
  return "chapter";
}

/** The lowest unused regular code (`01`–`98`), or null when all are taken. */
export function suggestNextCode(existing: Iterable<string>): string | null {
  const used = new Set(existing);
  for (let n = 1; n <= 98; n++) {
    const code = String(n).padStart(2, "0");
    if (!used.has(code)) return code;
  }
  return null;
}

/** A paragraph id: chapter code, a dot, three digits, an optional insertion letter (`03.014a`). */
export const PARAGRAPH_ID = /^(?:\d{2}|INT[1-9]?)\.\d{3}[a-z]?$/;
export const PARAGRAPH_ID_HINT =
  "Chapter code, a dot and three digits, e.g. 03.014, INT.002 or 03.014a";

/** A voice code, as voices are named in cowriter (`CHAR-LUZIA-SPEECH`, `NARR-MAIN`). */
export const VOICE_CODE = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*$/;
export const VOICE_CODE_HINT = "Capital letters, digits and hyphens, e.g. CHAR-LUZIA-SPEECH";

/** A scenario key: a place slug, optionally `--` and a period slug (`cachoeira--1868-1877`). */
export const SCENARIO_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:--[a-z0-9]+(?:-[a-z0-9]+)*)?$/;
export const SCENARIO_KEY_HINT =
  "Lowercase letters, digits and hyphens; a period after two hyphens, e.g. cachoeira--1868-1877";

/** A spot or lexicon key: lowercase ASCII words joined by single hyphens (`capitao-do-mato`). */
export const SLUG_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_KEY_HINT = "Lowercase letters, digits and single hyphens, e.g. capitao-do-mato";

/** A key suggested from a word: accents removed, lowercase, other characters to single hyphens. */
export function suggestKey(word: string): string {
  return word
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
