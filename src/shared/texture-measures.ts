/**
 * Texture measure labels, ported verbatim from cowriter's voice-generator `texture.py`
 * (`TARGET_LABELS`, read 2026-11-27). A voice's texture targets table and a chapter's texture
 * overrides name their rows with these labels; cowriter matches them case-insensitively, so
 * `key` is the lowercase label exactly as `texture.py` has it and `label` is how voice files
 * write it. `measure` is texture.py's internal measure key, kept for the texture check (E12).
 * Fixed in code like the framework; changing it is a product change.
 */

export interface TextureMeasure {
  /** Lowercase label, identical to the key in texture.py's TARGET_LABELS. */
  readonly key: string;
  /** The label as voice files write it. */
  readonly label: string;
  /** texture.py's measure key. */
  readonly measure: string;
}

const m = (label: string, measure: string): TextureMeasure =>
  Object.freeze({ key: label.toLowerCase(), label, measure });

export const TEXTURE_MEASURES: readonly TextureMeasure[] = Object.freeze([
  m("Paragraph length: average (words)", "paragraph length: mean words"),
  m("Paragraph length: spread (sd)", "paragraph length: spread (sd)"),
  m("Paragraph length: skew", "paragraph length: skew"),
  m("One-sentence paragraphs", "one-sentence paragraphs %"),
  m("Sentence length: average (words)", "sentence length: mean"),
  m("Sentence length: spread (sd)", "sentence length: spread (sd)"),
  m("Sentence length: skew", "sentence length: skew"),
  m("Very short sentences (5 words or fewer)", "very short (≤5 words) %"),
  m("Long sentences (30 words or more)", "long (≥30 words) %"),
  m("Fragments", "fragments %"),
  m('Compound ("and") sentences', "compound (and-chains) %"),
  m("Complex (subordinate) sentences", "complex (subordinate) %"),
  m("Interrupted sentences", "interrupted %"),
  m("Passive sentences", "passive %"),
  m("Sentences opening on And / But", "opens on And/But %"),
  m("Abstract nouns (share of nouns)", "abstract nouns % of nouns"),
  m("Sight words per 1,000", "sight per 1000"),
  m("Sound words per 1,000", "sound per 1000"),
  m("Smell words per 1,000", "smell per 1000"),
  m("Touch words per 1,000", "touch per 1000"),
  m("Taste words per 1,000", "taste per 1000"),
  m(
    "Deliberate repetition (3-word phrases repeated 3+ times, per 10,000 words)",
    "repeated 3-word phrases (≥3×) per 10k",
  ),
  m("Period and local words per 1,000", "period and local words per 1000"),
  m("Speech tags (said, asked…) per speech", "tagged speeches % ('said' etc.)"),
  m("Speech length: average (words)", "speech length: mean words"),
  m("Function-word distance from the blend (%)", "function-word distance %"),
  m("Sentences opening on the subject", "opens on subject %"),
  m("Opening variety (entropy)", "opening variety (entropy, max 2.3)"),
  m("Adjectives + adverbs per 100 words", "adjectives+adverbs per 100 words"),
  m("Word variety (MATTR-500)", "variety (MATTR-500)"),
  m("Named emotions per 1,000 words", "named emotions per 1000"),
  m("Body words per 1,000", "body words per 1000"),
  m("Explanation words per 1,000", "explanation words per 1000"),
  m('"but" per 1,000', "but"),
  m('"not" per 1,000', "not"),
]);

const BY_KEY = new Map(TEXTURE_MEASURES.map((x, i) => [x.key, { measure: x, index: i }]));

/** The measure for a label, matched case-insensitively as texture.py does, or null. */
export function textureMeasure(label: string): TextureMeasure | null {
  return BY_KEY.get(label.trim().toLowerCase())?.measure ?? null;
}

/** Position of a measure in the fixed list (for display order); -1 when unknown. */
export function measureIndex(key: string): number {
  return BY_KEY.get(key)?.index ?? -1;
}
