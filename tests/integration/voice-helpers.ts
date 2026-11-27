import { DIMENSIONS } from "@/shared/framework";

/** An Author Library entry's fields, with the first `scored` dimensions scored 3. */
export const authorInput = (name: string, scored = 0) => ({
  name,
  work: "The Body",
  tags: { person: "1st", addressedTo: "the reader", form: "plain narration", literacy: "educated" },
  portrait: "Plain, oral, generous; read The Body. Suits: spoken telling.",
  source: "library/king/STYLE.md",
  scores: Array.from({ length: DIMENSIONS.length }, (_, i) =>
    i < scored ? { score: 3, reason: `why ${i}` } : null,
  ),
});
