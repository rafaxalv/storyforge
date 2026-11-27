/**
 * Voices (cowriter's voice files) as data: the content schema with every limit, version
 * numbers, the dimension diff shown in a voice's history, and the chapter tuning rule.
 * Shared by the server (validation) and the pages (hints, sliders). Pure: no I/O.
 */
import { z } from "zod";
import {
  DIMENSIONS,
  LANGUAGE_SENSITIVE,
  SCENE_LEVEL,
  SCORE_MAX,
  SCORE_MIN,
  TAGS,
  type Dimension,
} from "./framework";
import { TEXTURE_MEASURES, measureIndex } from "./texture-measures";

export const VOICE_LIMITS = {
  voicesPerBook: 50,
  versionsPerVoice: 500,
  authorsPerBook: 100,
  rulesPerSet: 20,
  references: 10,
  caps: 12,
  guidance: 12,
  languageRules: 20,
  textureOverrides: 20,
  /** Serialized working copy, in characters of JSON. */
  contentChars: 256_000,
} as const;

export const VOICE_STATUSES = ["draft", "active", "retired"] as const;
export type VoiceStatus = (typeof VOICE_STATUSES)[number];

export const SETTING_STATUSES = ["to_settle", "settled"] as const;
export type SettingStatus = (typeof SETTING_STATUSES)[number];
export const SETTING_STATUS_LABEL: Readonly<Record<SettingStatus, string>> = {
  to_settle: "to settle",
  settled: "settled",
};

/** A trimmed text of at most `max` characters (may be empty). */
export const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max.toLocaleString("en")} characters`);
/** A trimmed, non-empty text of at most `max` characters. */
export const required = (max: number, what: string) => text(max).min(1, `Enter ${what}`);

export const VoiceName = required(120, "a name");
export const ChangeLogLine = required(500, "a change-log line");

/* ---------- dimensions ---------- */

/** A framework score: a whole number from 1 to 5. */
export const score = z
  .number()
  .int("Scores are whole numbers")
  .min(SCORE_MIN, "Scores go from 1 to 5")
  .max(SCORE_MAX, "Scores go from 1 to 5");

export const DimValue = z
  .strictObject({ base: score, min: score, max: score, note: text(300) })
  .refine((d) => d.min <= d.base && d.base <= d.max, {
    message: "The base must be inside the range (min ≤ base ≤ max)",
  });
export type DimValue = z.infer<typeof DimValue>;

/** Moves a dimension's base, keeping the range's width and clipping it to 1–5. */
export function moveBase(dim: DimValue, base: number): DimValue {
  const shift = base - dim.base;
  const min = Math.max(SCORE_MIN, Math.min(base, dim.min + shift));
  const max = Math.min(SCORE_MAX, Math.max(base, dim.max + shift));
  return { ...dim, base, min, max };
}

export function formatDim(d: DimValue | null): string {
  return d ? `${d.base} (${d.min}–${d.max})` : "not set";
}

/* ---------- rules, references, texture ---------- */

export const Rule = z.strictObject({
  title: required(200, "a rule title"),
  why: text(2_000),
  do: text(2_000),
  dont: text(2_000),
});
export type Rule = z.infer<typeof Rule>;

export const RULE_SETS = [
  { key: "voice", label: "Voice rules" },
  { key: "feeling", label: "Conveying feeling" },
  { key: "technique", label: "Narrative technique" },
  { key: "scene", label: "Scene architecture" },
] as const;
export type RuleSetKey = (typeof RULE_SETS)[number]["key"];

const ruleList = z.array(Rule).max(VOICE_LIMITS.rulesPerSet, "At most 20 rules in a set");

export const Weight = z
  .number()
  .int("Weights are whole percentages")
  .min(1, "Weights go from 1 to 100 %")
  .max(100, "Weights go from 1 to 100 %");

export const Reference = z.strictObject({
  name: required(120, "a name"),
  weight: Weight,
  why: text(1_000),
  /** An Author Library entry; dropped when the entry is deleted. */
  authorId: z.uuid().nullable(),
});
export type Reference = z.infer<typeof Reference>;

const references = z.array(Reference).max(VOICE_LIMITS.references, "At most 10 references");

export function weightsTotal(refs: readonly { weight: number }[]): number {
  return refs.reduce((sum, r) => sum + r.weight, 0);
}

export const Texture = z.strictObject({
  blend: references,
  caps: z.array(required(500, "a pattern cap")).max(VOICE_LIMITS.caps, "At most 12 pattern caps"),
  guidance: z
    .array(required(1_000, "a guidance item"))
    .max(VOICE_LIMITS.guidance, "At most 12 guidance items"),
});

/* ---------- language layers ---------- */

export const OFFSET_HINT = "Offsets are −1 or +1 with a reason, only on 4, 5, 6, 7 and 11";

export const Offset = z.strictObject({
  dim: z
    .number()
    .int()
    .refine((n) => LANGUAGE_SENSITIVE.includes(n), { message: OFFSET_HINT }),
  delta: z.union([z.literal(-1), z.literal(1)], { error: OFFSET_HINT }),
  reason: text(500).pipe(z.string().min(1, OFFSET_HINT)),
});
export type Offset = z.infer<typeof Offset>;

const measureKey = z
  .string()
  .refine((k) => measureIndex(k) >= 0, { message: "Pick a measure from the list" });

/** A number written in a texture table: target or range end, never negative. */
const measureNumber = z.number().finite().min(0, "Targets are not negative").max(100_000);

/** A measure with a target and an optional range: a texture target, or a chapter's override. */
const TargetFields = z.strictObject({
  key: measureKey,
  target: measureNumber,
  low: measureNumber.nullable(),
  high: measureNumber.nullable(),
});

type TargetShape = z.infer<typeof TargetFields>;
const withRange = <S extends z.ZodType<TargetShape>>(schema: S) =>
  schema
    .refine((t) => (t.low === null) === (t.high === null), {
      message: "Give both ends of the range, or neither",
    })
    .refine((t) => t.low === null || t.high === null || (t.low <= t.target && t.target <= t.high), {
      message: "The range must contain the target (low ≤ target ≤ high)",
    });

export const TextureTarget = withRange(TargetFields.extend({ note: text(300) }));
export type TextureTarget = z.infer<typeof TextureTarget>;

const unique =
  <T>(key: (x: T) => unknown, message: string) =>
  (xs: T[], ctx: z.RefinementCtx) => {
    const seen = new Set<unknown>();
    for (const x of xs) {
      const k = key(x);
      if (seen.has(k)) {
        ctx.addIssue({ code: "custom", message });
        return;
      }
      seen.add(k);
    }
  };

export const Layer = z.strictObject({
  references,
  offsets: z
    .array(Offset)
    .max(LANGUAGE_SENSITIVE.length)
    .superRefine(unique((o) => o.dim, "One offset per dimension")),
  vocabulary: text(4_000),
  phraseBuilding: text(4_000),
  address: text(4_000),
  literacyMarkers: text(4_000),
  rules: z
    .array(required(1_000, "a language rule"))
    .max(VOICE_LIMITS.languageRules, "At most 20 language rules"),
  targets: z
    .array(TextureTarget)
    .max(TEXTURE_MEASURES.length)
    .superRefine(unique((t) => t.key, "This layer already has that measure")),
  functionWords: text(2_000),
  referenceParagraph: text(6_000),
});
export type Layer = z.infer<typeof Layer>;

export function emptyLayer(): Layer {
  return {
    references: [],
    offsets: [],
    vocabulary: "",
    phraseBuilding: "",
    address: "",
    literacyMarkers: "",
    rules: [],
    targets: [],
    functionWords: "",
    referenceParagraph: "",
  };
}

export function isLayerEmpty(layer: Layer | undefined): boolean {
  return !layer || JSON.stringify(layer) === JSON.stringify(emptyLayer());
}

/** Targets in the order of the fixed measure list. */
export function sortTargets<T extends { key: string }>(targets: readonly T[]): T[] {
  return [...targets].sort((a, b) => measureIndex(a.key) - measureIndex(b.key));
}

/* ---------- tags and the whole voice ---------- */

const tagOption = (options: readonly string[]) =>
  z.string().refine((v) => v === "" || options.includes(v), { message: "Pick an option" });

const tagByKey = Object.fromEntries(TAGS.map((t) => [t.key, t.options as readonly string[]]));

export const Tags = z.strictObject({
  narrativePerson: tagOption(tagByKey.narrativePerson ?? []),
  addressedTo: tagOption(tagByKey.addressedTo ?? []),
  form: tagOption(tagByKey.form ?? []),
  literacy: tagOption(tagByKey.literacy ?? []),
  /** Which language layer applies; free text in cowriter. */
  language: text(60),
});
export type Tags = z.infer<typeof Tags>;

const LANGUAGE_KEY = /^[A-Z]{2}(?:-[A-Z]{2})?$/;

export const VoiceContent = z.strictObject({
  whoWhen: text(4_000),
  basedOn: text(4_000),
  tags: Tags,
  literacyNote: text(500),
  dims: z.array(DimValue.nullable()).length(DIMENSIONS.length),
  references,
  neighbours: text(4_000),
  openDecisions: text(4_000),
  rules: z.strictObject({
    voice: ruleList,
    feeling: ruleList,
    technique: ruleList,
    scene: ruleList,
  }),
  texture: Texture,
  layers: z.record(z.string().regex(LANGUAGE_KEY), Layer),
});
export type VoiceContent = z.infer<typeof VoiceContent>;

export function emptyContent(): VoiceContent {
  return {
    whoWhen: "",
    basedOn: "",
    tags: { narrativePerson: "", addressedTo: "", form: "", literacy: "", language: "" },
    literacyNote: "",
    dims: DIMENSIONS.map(() => null),
    references: [],
    neighbours: "",
    openDecisions: "",
    rules: { voice: [], feeling: [], technique: [], scene: [] },
    texture: { blend: [], caps: [], guidance: [] },
    layers: {},
  };
}

/** What a version snapshots, and what "changed since" compares. */
export interface VoiceSnapshot {
  name: string;
  status: VoiceStatus;
  content: VoiceContent;
}

/** JSON with object keys sorted, so equal voices give equal strings (hash input). */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Dimensions set per group, e.g. { A: 2, … }. */
export function setPerGroup(dims: readonly (DimValue | null)[]): Record<string, number> {
  const out: Record<string, number> = {};
  DIMENSIONS.forEach((d, i) => {
    out[d.group] = (out[d.group] ?? 0) + (dims[i] ? 1 : 0);
  });
  return out;
}

/* ---------- versions ---------- */

export interface VersionNumber {
  major: number;
  minor: number;
}

/** 0.1 first; then +0.1 (0.9 → 0.10), or the next whole number for a major version. */
export function nextVersion(prev: VersionNumber | null, major = false): VersionNumber {
  if (!prev) return major ? { major: 1, minor: 0 } : { major: 0, minor: 1 };
  return major ? { major: prev.major + 1, minor: 0 } : { major: prev.major, minor: prev.minor + 1 };
}

export function formatVersion(v: VersionNumber): string {
  return `${v.major}.${v.minor}`;
}

export interface DimChange {
  dimension: Dimension;
  from: DimValue | null;
  to: DimValue | null;
}

export interface VoiceDiff {
  dims: DimChange[];
  sections: string[];
}

const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b);

/** What changed from `a` (null: an empty voice) to `b`, for the history list. */
export function diffVoices(a: VoiceSnapshot | null, b: VoiceSnapshot): VoiceDiff {
  const before: VoiceSnapshot = a ?? { name: b.name, status: b.status, content: emptyContent() };
  const ca = before.content;
  const cb = b.content;
  const dims: DimChange[] = [];
  let notes = false;
  DIMENSIONS.forEach((dimension, i) => {
    const from = ca.dims[i] ?? null;
    const to = cb.dims[i] ?? null;
    const scale = (d: DimValue | null) => (d ? [d.base, d.min, d.max] : null);
    if (!same(scale(from), scale(to))) dims.push({ dimension, from, to });
    else if ((from?.note ?? "") !== (to?.note ?? "")) notes = true;
  });
  const sections: string[] = [];
  const profile =
    before.name !== b.name ||
    before.status !== b.status ||
    ca.whoWhen !== cb.whoWhen ||
    ca.basedOn !== cb.basedOn ||
    ca.literacyNote !== cb.literacyNote ||
    !same(ca.tags, cb.tags);
  if (profile) sections.push("Profile");
  if (notes) sections.push("Dimension notes");
  if (!same(ca.references, cb.references)) sections.push("Reference authors");
  if (ca.neighbours !== cb.neighbours) sections.push("Neighbour voices");
  for (const set of RULE_SETS) {
    if (!same(ca.rules[set.key], cb.rules[set.key])) sections.push(set.label);
  }
  if (!same(ca.texture, cb.texture)) sections.push("Texture");
  const codes = [...new Set([...Object.keys(ca.layers), ...Object.keys(cb.layers)])].sort();
  for (const code of codes) {
    const la = ca.layers[code] ?? emptyLayer();
    const lb = cb.layers[code] ?? emptyLayer();
    if (!same(la, lb)) sections.push(`Language layer: ${code}`);
  }
  if (ca.openDecisions !== cb.openDecisions) sections.push("Open decisions");
  return { dims, sections };
}

/* ---------- chapter tuning ---------- */

/** Offsets from the voice's base, by dimension number. */
export const Tuning = z.record(z.string().regex(/^\d{1,2}$/), z.number().int().min(-4).max(4));
export type Tuning = z.infer<typeof Tuning>;

export const TextureOverride = withRange(TargetFields);
export type TextureOverride = z.infer<typeof TextureOverride>;

export const TextureOverrides = z
  .array(TextureOverride)
  .max(VOICE_LIMITS.textureOverrides, "At most 20 texture overrides")
  .superRefine(unique((t) => t.key, "This chapter already overrides that measure"));

export const TUNING_REFUSAL = {
  scene: "Scene cards set this dimension; it is not tuned per chapter.",
  unset: "The voice has not set this dimension yet.",
  scale: "Values go from 1 to 5.",
  range:
    "Outside the voice's range. Override it with a reason, or change the voice in Writing styles.",
  reason: "Write a reason before overriding the voice's range.",
} as const;
export type TuningRefusal = keyof typeof TUNING_REFUSAL;

export interface TuningState {
  tuning: Tuning;
  overrides: readonly number[];
  reason: string;
}

/** The chapter's value of a dimension, or null when the voice has not set it. */
export function chapterValue(dim: DimValue | null, offset: number | undefined): number | null {
  return dim ? dim.base + (offset ?? 0) : null;
}

export function isOutside(dim: DimValue | null, value: number | null): boolean {
  return !!dim && value !== null && (value < dim.min || value > dim.max);
}

/**
 * Checks one change to a chapter's tuning: dimension `n` to `value` (null clears it), with
 * `override` saying whether the author allows a value outside the voice's range. Only the
 * changed dimension is checked; values a later range change left outside stay as they are.
 */
export function checkTuning(
  dims: readonly (DimValue | null)[],
  state: TuningState,
  change: { n: number; value: number | null; override: boolean },
): { ok: true; state: TuningState } | { ok: false; reason: TuningRefusal } {
  const { n, value, override } = change;
  if (SCENE_LEVEL.includes(n)) return { ok: false, reason: "scene" };
  const dim = dims[n - 1] ?? null;
  if (!dim) return { ok: false, reason: "unset" };
  const tuning = { ...state.tuning };
  let overrides = state.overrides.filter((x) => x !== n);
  if (value === null || value === dim.base) {
    delete tuning[String(n)];
  } else {
    if (!Number.isInteger(value) || value < SCORE_MIN || value > SCORE_MAX) {
      return { ok: false, reason: "scale" };
    }
    const outside = value < dim.min || value > dim.max;
    if (outside && !override) return { ok: false, reason: "range" };
    if (outside) {
      if (!state.reason.trim()) return { ok: false, reason: "reason" };
      overrides = [...overrides, n].sort((a, b) => a - b);
    }
    tuning[String(n)] = value - dim.base;
  }
  return { ok: true, state: { tuning, overrides, reason: state.reason } };
}

/** "Sensory detail +1; Peak treatment +1", as cowriter's chapter files write the tuning. */
export function tuningLine(tuning: Tuning): string {
  return Object.entries(tuning)
    .map(([n, off]) => [Number(n), off] as const)
    .filter(([, off]) => off !== 0)
    .sort(([a], [b]) => a - b)
    .map(([n, off]) => `${DIMENSIONS[n - 1]?.name ?? n} ${off > 0 ? "+" : ""}${off}`)
    .join("; ");
}
