/**
 * Private-library rules shared by the server (validation) and the forms (hints, limits).
 */
import { z } from "zod";
import {
  PARAGRAPH_ID,
  PARAGRAPH_ID_HINT,
  SCENARIO_KEY,
  SCENARIO_KEY_HINT,
  SLUG_KEY,
  SLUG_KEY_HINT,
  VOICE_CODE,
  VOICE_CODE_HINT,
} from "./id-scheme";

export const LIBRARY_LIMITS = {
  folders: 200,
  folderDepth: 5,
  researchDocs: 2_000,
  characters: 500,
  characterGroups: 100,
  stageNames: 12,
  facts: 5_000,
  scenarios: 300,
  spotsPerScenario: 200,
  colourRows: 300,
  lexicon: 3_000,
} as const;

export const MAX_CHARS = {
  researchDoc: 300_000,
  characterBody: 50_000,
  bibleIntro: 50_000,
  groupIntro: 20_000,
  scenarioBody: 100_000,
  scenarioSection: 50_000,
  spot: 10_000,
  curve: 50_000,
} as const;

export const LIBRARY_SECTIONS = [
  { id: "research", label: "Research" },
  { id: "characters", label: "Characters" },
  { id: "continuity", label: "Continuity" },
  { id: "scenarios", label: "Scenarios" },
  { id: "colour-script", label: "Colour script" },
  { id: "lexicon", label: "Lexicon" },
] as const;
export type LibrarySection = (typeof LIBRARY_SECTIONS)[number]["id"];

const text = (min: number, max: number, what: string) =>
  z
    .string()
    .trim()
    .min(min, min > 0 ? `Enter ${what}` : undefined)
    .max(max, `At most ${max.toLocaleString("en")} characters`);

export const FolderName = text(1, 80, "a folder name").refine((v) => !/[\\/]/.test(v), {
  message: "A folder name can't contain / or \\",
});
export const DocTitle = text(1, 200, "a title");

export const VoiceCode = z
  .string()
  .trim()
  .max(60, "At most 60 characters")
  .regex(VOICE_CODE, VOICE_CODE_HINT);
/** Optional voice code: "" means none. */
export const OptionalVoiceCode = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? null : v),
  VoiceCode.nullable(),
);

export const StageNames = z
  .array(z.object({ stage: text(1, 120, "the stage"), name: text(1, 120, "the name") }))
  .max(12, "At most 12 names by stage");

export const CharacterKind = z.enum(["character", "group", "note"]);
export const CharacterName = text(1, 120, "a name");
export const GroupTitle = text(1, 120, "a title");

export const ContinuityCategory = z.enum([
  "character",
  "place",
  "object",
  "date",
  "money",
  "open-thread",
]);
export const CATEGORY_LABELS: Record<z.infer<typeof ContinuityCategory>, string> = {
  character: "Character",
  place: "Place",
  object: "Object",
  date: "Date",
  money: "Money",
  "open-thread": "Open thread",
};
export const FactText = text(1, 2_000, "the fact");
export const ParagraphRef = z.string().trim().regex(PARAGRAPH_ID, PARAGRAPH_ID_HINT);
/** Paragraph refs typed as a list ("01.003, 01.017") or an array. */
export const ParagraphRefs = z.preprocess(
  (v) =>
    typeof v === "string"
      ? v
          .split(/[\s,;]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : v,
  z.array(ParagraphRef).max(50, "At most 50 references"),
);

export const ScenarioKey = z
  .string()
  .trim()
  .min(1, "Enter a key")
  .max(80, "At most 80 characters")
  .regex(SCENARIO_KEY, SCENARIO_KEY_HINT);
export const SlugKey = z
  .string()
  .trim()
  .min(1, "Enter a key")
  .max(60, "At most 60 characters")
  .regex(SLUG_KEY, SLUG_KEY_HINT);
export const ScenarioFields = z.object({
  place: text(1, 120, "the place"),
  period: z.string().trim().max(120, "At most 120 characters"),
  truthLine: z.string().trim().max(500, "At most 500 characters"),
  usedBy: z.string().trim().max(500, "At most 500 characters"),
});

const rowField = z.string().trim().max(500, "At most 500 characters");
export const ColourRowFields = z.object({
  label: rowField,
  chapters: rowField,
  dominant: rowField,
  accent: rowField,
  light: rowField,
  air: rowField,
  feeling: rowField,
  note: rowField,
});
export type ColourRowInput = z.infer<typeof ColourRowFields>;
export const COLOUR_COLUMNS = [
  ["chapters", "Chapters"],
  ["dominant", "Dominant colour"],
  ["accent", "Accent"],
  ["light", "Light"],
  ["air", "Air"],
  ["feeling", "Feeling"],
  ["note", "Note"],
] as const;

export const LexiconKind = z.enum(["word", "saying"]);
export const LexiconFields = z.object({
  key: SlugKey,
  kind: LexiconKind,
  word: text(1, 200, "the word or saying"),
  originLanguage: z.string().trim().max(60, "At most 60 characters"),
  usedBy: z.string().trim().max(500, "At most 500 characters"),
  source: z.string().trim().max(500, "At most 500 characters"),
});
export const TERM_MAX = 200;
export const NOTE_MAX = 2_000;

/**
 * Per-language strings checked against the book's languages: keys must be book language
 * codes; empty values are dropped.
 */
export function cleanLangMap(
  input: unknown,
  codes: readonly string[],
  max: number,
): { ok: true; map: Record<string, string> } | { ok: false; error: string } {
  if (input === undefined || input === null) return { ok: true, map: {} };
  if (typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Invalid" };
  const map: Record<string, string> = {};
  for (const [code, value] of Object.entries(input)) {
    if (!codes.includes(code))
      return { ok: false, error: `${code} is not a language of this book` };
    if (typeof value !== "string") return { ok: false, error: "Invalid" };
    const v = value.trim();
    if (v.length > max)
      return { ok: false, error: `At most ${max.toLocaleString("en")} characters` };
    if (v) map[code] = v;
  }
  return { ok: true, map };
}
