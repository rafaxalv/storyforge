import { ZodError } from "zod";
import { beforeEach, describe, expect, it } from "vitest";
import { BookValidationError, Conflict } from "@/server/books/core";
import {
  addColourRow,
  createScenario,
  createSpot,
  deleteScenario,
  getColourScript,
  getScenario,
  listScenarios,
  moveColourRow,
  moveSpot,
  resolveSpot,
  saveColourCurve,
  saveScenarioSection,
  updateSpot,
} from "@/server/library/scenarios";
import { plainText } from "@/shared/rich-text";
import { makeAuthor, makeBook, rejects, resetBooks } from "./book-helpers";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

describe("scenarios: Scenarios", () => {
  beforeEach(resetBooks);

  it("Base and period", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: base } = await createScenario(a, id, { key: "cachoeira", place: "Cachoeira" });
    const { id: period } = await createScenario(a, id, {
      key: "cachoeira--1868-1877",
      place: "Cachoeira",
      period: "c. 1868–1877",
      baseId: base,
    });
    const list = await listScenarios(a, id);
    expect(list.find((s) => s.id === period)).toMatchObject({
      kind: "period",
      baseId: base,
      period: "c. 1868–1877",
    });
    expect(list.find((s) => s.id === base)).toMatchObject({
      kind: "base",
      baseId: null,
      period: null,
    });
    await rejects(
      () => createScenario(a, id, { key: "x--1900", place: "X", baseId: period }),
      BookValidationError,
    );
  });

  it("Invalid or duplicate key", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    await createScenario(a, id, { key: "cachoeira", place: "Cachoeira" });
    await rejects(() => createScenario(a, id, { key: "Cachoeira 1868", place: "X" }), ZodError);
    await rejects(
      () => createScenario(a, id, { key: "cachoeira", place: "X" }),
      BookValidationError,
    );
  });

  it("Delete a base with periods: refused", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: base } = await createScenario(a, id, { key: "engenho", place: "Engenho" });
    const { id: period } = await createScenario(a, id, {
      key: "engenho--1845-1858",
      place: "Engenho",
      baseId: base,
    });
    await rejects(() => deleteScenario(a, id, base), BookValidationError);
    await deleteScenario(a, id, period);
    await deleteScenario(a, id, base);
    expect(await listScenarios(a, id)).toEqual([]);
  });

  it("Traps and established details are their own sections; saves are versioned", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: s } = await createScenario(a, id, {
      key: "cachoeira--1868-1877",
      place: "Cachoeira",
      baseId: (await createScenario(a, id, { key: "cachoeira", place: "Cachoeira" })).id,
    });
    await saveScenarioSection(a, id, s, "body", doc("The same river town."), 1);
    await saveScenarioSection(a, id, s, "traps", doc("No bridge until 1885."), 2);
    await saveScenarioSection(
      a,
      id,
      s,
      "established",
      doc("Luzia's room: one whitewashed room."),
      3,
    );
    await rejects(() => saveScenarioSection(a, id, s, "body", doc("stale"), 3), Conflict);
    await rejects(() => saveScenarioSection(a, id, s, "nope", doc("x"), 4), ZodError);
    const v = await getScenario(a, id, s);
    expect([plainText(v.body), plainText(v.traps), plainText(v.established)]).toEqual([
      "The same river town.",
      "No bridge until 1885.",
      "Luzia's room: one whitewashed room.",
    ]);
  });
});

describe("scenarios: Spots", () => {
  beforeEach(resetBooks);

  it("Add spots; reorder; rename; Resolve a reference", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: s } = await createScenario(a, id, { key: "cachoeira", place: "Cachoeira" });
    const { id: quay } = await createSpot(a, id, s, { key: "quay", body: doc("The river front.") });
    const { id: market } = await createSpot(a, id, s, { key: "market" });
    await rejects(() => createSpot(a, id, s, { key: "quay" }), BookValidationError);
    await rejects(() => createSpot(a, id, s, { key: "Quay Side" }), ZodError);
    await moveSpot(a, id, market, "up");
    expect((await getScenario(a, id, s)).spots.map((x) => x.key)).toEqual(["market", "quay"]);

    const found = await resolveSpot(a, id, "cachoeira#quay");
    expect(found).toMatchObject({ found: true, spotId: quay });
    expect(await resolveSpot(a, id, "cachoeira#bridge")).toEqual({
      found: false,
      reason: "no-spot",
    });
    expect(await resolveSpot(a, id, "salvador#port")).toEqual({
      found: false,
      reason: "no-scenario",
    });
    expect(await resolveSpot(a, id, "nonsense")).toEqual({ found: false, reason: "bad-ref" });

    await updateSpot(a, id, quay, { key: "cais" });
    expect(await resolveSpot(a, id, "cachoeira#cais")).toMatchObject({ found: true });
  });
});

describe("scenarios: Colour script", () => {
  beforeEach(resetBooks);

  it("curve versioned from 0; Rows in story order", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    expect((await getColourScript(a, id)).version).toBe(0);
    await saveColourCurve(a, id, doc("Part I warm and earthy."), 0);
    await rejects(() => saveColourCurve(a, id, doc("x"), 0), Conflict);
    const { id: eng } = await createScenario(a, id, {
      key: "engenho--1845-1858",
      place: "Engenho",
    });
    const { id: cach } = await createScenario(a, id, {
      key: "cachoeira--1859-1865",
      place: "Cachoeira",
    });
    await addColourRow(a, id, {
      scenarioId: eng,
      chapters: "1–2",
      dominant: "cane green",
      accent: "furnace orange",
      light: "glare",
      air: "humid",
      feeling: "warmth",
      note: "The book's warmest place.",
    });
    const { id: second } = await addColourRow(a, id, {
      scenarioId: cach,
      chapters: "3",
      dominant: "river brown",
    });
    await moveColourRow(a, id, second, "up");
    const cs = await getColourScript(a, id);
    expect(plainText(cs.curve)).toBe("Part I warm and earthy.");
    expect(cs.rows.map((r) => r.scenarioKey)).toEqual([
      "cachoeira--1859-1865",
      "engenho--1845-1858",
    ]);
    expect(cs.rows[1]).toMatchObject({
      dominant: "cane green",
      accent: "furnace orange",
      note: "The book's warmest place.",
    });
    await rejects(() => addColourRow(a, id, { note: "x".repeat(501) }), ZodError);
  });

  it("Scenario deleted: the row keeps its text", async () => {
    const a = await makeAuthor();
    const id = await makeBook(a);
    const { id: s } = await createScenario(a, id, { key: "humaita--1868", place: "Humaitá" });
    await addColourRow(a, id, { scenarioId: s, label: "Humaitá", dominant: "fog grey" });
    await deleteScenario(a, id, s);
    expect((await getColourScript(a, id)).rows).toEqual([
      expect.objectContaining({
        scenarioId: null,
        scenarioKey: null,
        label: "Humaitá",
        dominant: "fog grey",
      }),
    ]);
  });
});
