import { describe, expect, it } from "vitest";
import {
  DimValue,
  Layer,
  OFFSET_HINT,
  TextureOverrides,
  TextureTarget,
  VoiceContent,
  canonicalJson,
  checkTuning,
  diffVoices,
  emptyContent,
  emptyLayer,
  formatVersion,
  moveBase,
  nextVersion,
  setPerGroup,
  tuningLine,
  weightsTotal,
  type VoiceSnapshot,
} from "@/shared/voice";
import { TEXTURE_MEASURES, textureMeasure } from "@/shared/texture-measures";
import { VOICE_TYPES, isVoiceId, voiceIdHint } from "@/shared/id-scheme";

const dim = (base: number, min: number, max: number, note = "") => ({ base, min, max, note });

describe("voices: Voice identity (id per type)", () => {
  it.each([
    ["narrator", "NARR-KING"],
    ["author", "AUTHOR-MAIN"],
    ["base-voice", "BASE-LETTERS-DESPERATE"],
    ["base-speech", "BASE-SPEECH-SLAVES"],
    ["character-speech", "CHAR-LUZIA-SPEECH"],
    ["document", "DOC-LETTERS"],
  ] as const)("accepts a %s id %s", (type, id) => {
    expect(isVoiceId(id, type)).toBe(true);
  });

  it.each([
    ["character-speech", "LUZIA-SPEECH"],
    ["character-speech", "CHAR-LUZIA"],
    ["narrator", "narr king"],
    ["narrator", "NARR-"],
    ["narrator", "CHAR-LUZIA-SPEECH"],
    ["narrator", `NARR-${"X".repeat(40)}`],
    ["document", "DOC--X"],
  ] as const)("refuses a %s id %j", (type, id) => {
    expect(isVoiceId(id, type)).toBe(false);
  });

  it("hints show the expected form", () => {
    expect(voiceIdHint("character-speech")).toContain("CHAR-LUZIA-SPEECH");
    for (const t of VOICE_TYPES) expect(voiceIdHint(t)).toMatch(/[A-Z]+-/);
  });
});

describe("voices: Texture targets (fixed measure list)", () => {
  it("ports all of texture.py's TARGET_LABELS", () => {
    expect(TEXTURE_MEASURES).toHaveLength(35);
    expect(new Set(TEXTURE_MEASURES.map((m) => m.key)).size).toBe(35);
  });

  it("matches labels case-insensitively, as texture.py does", () => {
    expect(textureMeasure("Sentence length: average (words)")?.measure).toBe(
      "sentence length: mean",
    );
    expect(textureMeasure("named emotions per 1,000 words")?.label).toBe(
      "Named emotions per 1,000 words",
    );
    expect(textureMeasure("Word variety (MATTR-500)")?.key).toBe("word variety (mattr-500)");
    expect(textureMeasure('"but" per 1,000')?.measure).toBe("but");
    expect(textureMeasure("Sound words per 1,000")?.measure).toBe("sound per 1000");
    expect(textureMeasure("Sentences per minute")).toBeNull();
  });
});

describe("voices: Thirty-one dimensions", () => {
  it("accepts a base inside the range", () => {
    expect(DimValue.safeParse(dim(4, 3, 5, "close")).success).toBe(true);
  });

  it.each([
    ["base outside the range", dim(2, 3, 5)],
    ["a value of 0", dim(0, 0, 3)],
    ["a value of 6", dim(5, 4, 6)],
    ["a fraction", dim(2.5, 2, 3)],
  ])("refuses %s", (_, d) => {
    expect(DimValue.safeParse(d).success).toBe(false);
  });

  it("moving the base keeps the range width, clipped to the scale", () => {
    expect(moveBase(dim(3, 2, 4), 5)).toMatchObject({ base: 5, min: 4, max: 5 });
    expect(moveBase(dim(3, 2, 4), 1)).toMatchObject({ base: 1, min: 1, max: 2 });
    expect(moveBase(dim(3, 2, 4), 4)).toMatchObject({ base: 4, min: 3, max: 5 });
  });

  it("counts set dimensions per group", () => {
    const c = emptyContent();
    c.dims[0] = dim(4, 3, 5);
    c.dims[4] = dim(2, 1, 3);
    expect(setPerGroup(c.dims)).toMatchObject({ A: 1, B: 1, G: 0 });
  });
});

describe("voices: Language offsets", () => {
  const layer = (offsets: unknown) => Layer.safeParse({ ...emptyLayer(), offsets });

  it("accepts +1 on 4 Orality with a reason", () => {
    expect(layer([{ dim: 4, delta: 1, reason: "spoken telling" }]).success).toBe(true);
  });

  it.each([
    ["+2 on 4", [{ dim: 4, delta: 2, reason: "x" }]],
    ["an offset on 12", [{ dim: 12, delta: 1, reason: "x" }]],
    ["no reason", [{ dim: 5, delta: -1, reason: "  " }]],
    [
      "two offsets on one dimension",
      [
        { dim: 5, delta: 1, reason: "a" },
        { dim: 5, delta: -1, reason: "b" },
      ],
    ],
  ])("refuses %s", (_, offsets) => {
    const r = layer(offsets);
    expect(r.success).toBe(false);
  });

  it("names the rule in the message", () => {
    const r = layer([{ dim: 12, delta: 1, reason: "x" }]);
    expect(r.success || r.error.issues[0]?.message).toBe(OFFSET_HINT);
  });
});

describe("voices: Texture targets (rows)", () => {
  const key = "sentence length: average (words)";

  it("accepts a target with a range and a note", () => {
    expect(
      TextureTarget.safeParse({ key, target: 14.2, low: 11, high: 17, note: "Anchor: King" })
        .success,
    ).toBe(true);
  });

  it.each([
    [
      "an unknown measure",
      { key: "sentences per minute", target: 1, low: null, high: null, note: "" },
    ],
    ["a low above the target", { key, target: 14, low: 15, high: 17, note: "" }],
    ["one end of the range only", { key, target: 14, low: 11, high: null, note: "" }],
  ])("refuses %s", (_, row) => {
    expect(TextureTarget.safeParse(row).success).toBe(false);
  });

  it("refuses a measure twice in one layer", () => {
    const row = { key, target: 14, low: null, high: null, note: "" };
    expect(Layer.safeParse({ ...emptyLayer(), targets: [row, row] }).success).toBe(false);
  });
});

describe("voices: Reference authors and the whole schema", () => {
  it("totals weights", () => {
    expect(weightsTotal([{ weight: 50 }, { weight: 30 }])).toBe(80);
  });

  it("accepts an empty voice", () => {
    expect(VoiceContent.safeParse(emptyContent()).success).toBe(true);
  });

  it("refuses unknown keys (strict schema)", () => {
    expect(VoiceContent.safeParse({ ...emptyContent(), html: "<b>" }).success).toBe(false);
    const c = emptyContent();
    expect(VoiceContent.safeParse({ ...c, rules: { ...c.rules, extra: [] } }).success).toBe(false);
  });

  it("refuses a layer keyed by something that is not a language code", () => {
    expect(
      VoiceContent.safeParse({ ...emptyContent(), layers: { en: emptyLayer() } }).success,
    ).toBe(false);
  });

  it("refuses more than 20 rules in a set", () => {
    const c = emptyContent();
    c.rules.voice = Array.from({ length: 21 }, (_, i) => ({
      title: `r${i}`,
      why: "",
      do: "",
      dont: "",
    }));
    expect(VoiceContent.safeParse(c).success).toBe(false);
  });

  it("canonical JSON ignores key order", () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe(
      canonicalJson({ a: [{ c: 3, d: 2 }], b: 1 }),
    );
  });
});

describe("voices: Voice versions (numbers)", () => {
  it("starts at 0.1, steps by 0.1, 0.9 → 0.10, major → next whole number", () => {
    expect(formatVersion(nextVersion(null))).toBe("0.1");
    expect(formatVersion(nextVersion({ major: 0, minor: 1 }))).toBe("0.2");
    expect(formatVersion(nextVersion({ major: 0, minor: 9 }))).toBe("0.10");
    expect(formatVersion(nextVersion({ major: 0, minor: 3 }, true))).toBe("1.0");
    expect(formatVersion(nextVersion({ major: 1, minor: 0 }))).toBe("1.1");
    expect(formatVersion(nextVersion(null, true))).toBe("1.0");
  });
});

describe("voices: Version history (diff)", () => {
  const snap = (edit?: (s: VoiceSnapshot) => void): VoiceSnapshot => {
    const s: VoiceSnapshot = { name: "Narrator King", status: "draft", content: emptyContent() };
    s.content.dims[4] = dim(2, 1, 3);
    edit?.(s);
    return s;
  };

  it("lists changed dimensions as old → new and the other sections by name", () => {
    const a = snap();
    const b = snap((s) => {
      s.content.dims[4] = dim(3, 2, 4);
      s.content.rules.voice = [{ title: "Short", why: "", do: "", dont: "" }];
    });
    const d = diffVoices(a, b);
    expect(d.dims).toHaveLength(1);
    expect(d.dims[0]?.dimension.number).toBe(5);
    expect(d.dims[0]?.from).toMatchObject({ base: 2, min: 1, max: 3 });
    expect(d.dims[0]?.to).toMatchObject({ base: 3, min: 2, max: 4 });
    expect(d.sections).toEqual(["Voice rules"]);
  });

  it("a first version lists only the set dimensions", () => {
    const d = diffVoices(null, snap());
    expect(d.dims.map((c) => c.dimension.number)).toEqual([5]);
  });

  it("a changed note is a section, not a dimension change", () => {
    const d = diffVoices(
      snap(),
      snap((s) => (s.content.dims[4] = dim(2, 1, 3, "new"))),
    );
    expect(d.dims).toEqual([]);
    expect(d.sections).toEqual(["Dimension notes"]);
  });

  it("names a language layer and the profile", () => {
    const d = diffVoices(
      snap(),
      snap((s) => {
        s.status = "active";
        s.content.layers.EN = { ...emptyLayer(), vocabulary: "plain" };
      }),
    );
    expect(d.sections).toEqual(["Profile", "Language layer: EN"]);
  });
});

describe("chapter-writing-style: tuning rule", () => {
  const dims = emptyContent().dims;
  dims[7] = dim(3, 2, 4); // 8 Sensory detail
  dims[27] = dim(3, 2, 4); // 28 Scene opening
  const none = { tuning: {}, overrides: [], reason: "" };

  it("tunes inside the range", () => {
    const r = checkTuning(dims, none, { n: 8, value: 4, override: false });
    expect(r).toEqual({ ok: true, state: { tuning: { "8": 1 }, overrides: [], reason: "" } });
    expect(r.ok && tuningLine(r.state.tuning)).toBe("Sensory detail +1");
  });

  it("stops at the range without an override", () => {
    expect(checkTuning(dims, none, { n: 8, value: 5, override: false })).toEqual({
      ok: false,
      reason: "range",
    });
  });

  it("an override needs a reason, then is recorded", () => {
    expect(checkTuning(dims, none, { n: 8, value: 5, override: true })).toEqual({
      ok: false,
      reason: "reason",
    });
    const r = checkTuning(
      dims,
      { ...none, reason: "the fire" },
      { n: 8, value: 5, override: true },
    );
    expect(r.ok && r.state).toEqual({ tuning: { "8": 2 }, overrides: [8], reason: "the fire" });
  });

  it("refuses scene dimensions, unset dimensions and values off the scale", () => {
    expect(checkTuning(dims, none, { n: 28, value: 4, override: false })).toMatchObject({
      reason: "scene",
    });
    expect(checkTuning(dims, none, { n: 1, value: 4, override: false })).toMatchObject({
      reason: "unset",
    });
    expect(
      checkTuning(dims, { ...none, reason: "x" }, { n: 8, value: 6, override: true }),
    ).toMatchObject({ reason: "scale" });
  });

  it("back to the base clears the dimension and its override", () => {
    const r = checkTuning(
      dims,
      { tuning: { "8": 2 }, overrides: [8], reason: "x" },
      { n: 8, value: 3, override: false },
    );
    expect(r.ok && r.state).toEqual({ tuning: {}, overrides: [], reason: "x" });
  });

  it("a range narrowed later does not block changes to other dimensions", () => {
    const narrowed = [...dims];
    narrowed[7] = dim(3, 2, 3);
    narrowed[0] = dim(3, 2, 4);
    const r = checkTuning(
      narrowed,
      { tuning: { "8": 1 }, overrides: [], reason: "" },
      { n: 1, value: 4, override: false },
    );
    expect(r.ok && r.state.tuning).toEqual({ "8": 1, "1": 1 });
  });

  it("texture overrides: known measures, once each, range containing the target", () => {
    const ok = { key: "sound words per 1,000", target: 4.5, low: 3, high: 6 };
    expect(TextureOverrides.safeParse([ok]).success).toBe(true);
    expect(TextureOverrides.safeParse([ok, ok]).success).toBe(false);
    expect(TextureOverrides.safeParse([{ ...ok, low: 5 }]).success).toBe(false);
    expect(TextureOverrides.safeParse([{ ...ok, key: "noise" }]).success).toBe(false);
  });
});
