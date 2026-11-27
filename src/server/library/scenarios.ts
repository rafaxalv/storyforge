/**
 * Scenarios (places and their periods) with spots addressable as `scenario#spot`, and the
 * colour script.
 */
import { and, asc, count, eq, sql } from "drizzle-orm";
import { MoveDirection, moveWithin } from "@/shared/books";
import {
  ColourRowFields,
  LIBRARY_LIMITS,
  MAX_CHARS,
  ScenarioFields,
  ScenarioKey,
  SlugKey,
} from "@/shared/library";
import { emptyDoc, parseRichText, textLength, type RichDoc } from "@/shared/rich-text";
import type { Actor } from "../auth/actor";
import {
  BookValidationError,
  Conflict,
  Version,
  checkLimit,
  childIn,
  dbNow,
  isUniqueViolation,
  ownedBook,
  withBook,
  writeOrder,
  type Db,
} from "../books/core";
import { getDb } from "../db/client";
import {
  colourScript,
  colourScriptRow,
  scenario,
  scenarioSpot,
  type ScenarioKind,
} from "../db/schema";
import { libraryLog } from "./log";
import { z } from "zod";

const lib = (body: unknown, max: number) =>
  parseRichText(body, { maxChars: max, nodes: "library" });

const scenarioIds = async (db: Db, bookId: string) =>
  (
    await db
      .select({ id: scenario.id })
      .from(scenario)
      .where(eq(scenario.bookId, bookId))
      .orderBy(asc(scenario.position))
  ).map((r) => r.id);

const DUPLICATE_KEY = "This book already has a scenario with that key.";

export interface ScenarioInput {
  key?: unknown;
  baseId?: unknown;
  place?: unknown;
  period?: unknown;
  truthLine?: unknown;
  usedBy?: unknown;
}

/** Creates a base (no baseId) or a period of a base. */
export async function createScenario(
  actor: Actor,
  bookId: unknown,
  input: ScenarioInput,
): Promise<{ id: string }> {
  const key = ScenarioKey.parse(input.key);
  const fields = ScenarioFields.parse({
    place: input.place,
    period: input.period ?? "",
    truthLine: input.truthLine ?? "",
    usedBy: input.usedBy ?? "",
  });
  return withBook(actor, bookId, "library.scenario.create", async (tx, owned) => {
    let baseId: string | null = null;
    if (input.baseId !== undefined && input.baseId !== null && input.baseId !== "") {
      const base = await childIn(tx, scenario, owned.id, input.baseId);
      if (base.kind !== "base")
        throw new BookValidationError("A period belongs to a base place.", "baseId");
      baseId = base.id;
    }
    const kind: ScenarioKind = baseId ? "period" : "base";
    const ids = await scenarioIds(tx, owned.id);
    checkLimit(ids.length, LIBRARY_LIMITS.scenarios, "scenarios", "scenarios");
    try {
      const [row] = await tx
        .insert(scenario)
        .values({
          bookId: owned.id,
          key,
          kind,
          baseId,
          place: fields.place,
          period: kind === "period" ? fields.period || null : null,
          truthLine: fields.truthLine,
          usedBy: fields.usedBy,
          body: emptyDoc(),
          traps: emptyDoc(),
          established: emptyDoc(),
          position: ids.length,
        })
        .returning({ id: scenario.id });
      if (!row) throw new Error("scenario insert returned nothing");
      libraryLog().info(
        {
          event: "scenario.created",
          userId: actor.userId,
          bookId: owned.id,
          scenarioId: row.id,
          kind,
        },
        "scenario created",
      );
      return row;
    } catch (err) {
      if (isUniqueViolation(err, "scenario_key_uq"))
        throw new BookValidationError(DUPLICATE_KEY, "key");
      throw err;
    }
  });
}

export async function updateScenario(
  actor: Actor,
  bookId: unknown,
  scenarioId: unknown,
  input: ScenarioInput,
): Promise<void> {
  await withBook(actor, bookId, "library.scenario.update", async (tx, owned) => {
    const s = await childIn(tx, scenario, owned.id, scenarioId);
    const fields = ScenarioFields.parse({
      place: input.place ?? s.place,
      period: input.period ?? s.period ?? "",
      truthLine: input.truthLine ?? s.truthLine,
      usedBy: input.usedBy ?? s.usedBy,
    });
    const key = input.key === undefined ? s.key : ScenarioKey.parse(input.key);
    try {
      await tx
        .update(scenario)
        .set({
          key,
          place: fields.place,
          period: s.kind === "period" ? fields.period || null : null,
          truthLine: fields.truthLine,
          usedBy: fields.usedBy,
          updatedAt: dbNow(),
        })
        .where(eq(scenario.id, s.id));
    } catch (err) {
      if (isUniqueViolation(err, "scenario_key_uq"))
        throw new BookValidationError(DUPLICATE_KEY, "key");
      throw err;
    }
    libraryLog().info(
      { event: "scenario.updated", userId: actor.userId, bookId: owned.id, scenarioId: s.id },
      "scenario updated",
    );
  });
}

const ScenarioSection = z.enum(["body", "traps", "established"]);

/** Versioned save of one rich-text section (body, anachronism traps, established details). */
export async function saveScenarioSection(
  actor: Actor,
  bookId: unknown,
  scenarioId: unknown,
  section: unknown,
  body: unknown,
  version: unknown,
): Promise<{ version: number }> {
  const which = ScenarioSection.parse(section);
  const expected = Version.parse(version);
  const doc = lib(body, which === "body" ? MAX_CHARS.scenarioBody : MAX_CHARS.scenarioSection);
  const owned = await ownedBook(actor, bookId, "library.scenario.save");
  const s = await childIn(getDb(), scenario, owned.id, scenarioId);
  const [row] = await getDb()
    .update(scenario)
    .set({ [which]: doc, version: sql`${scenario.version} + 1`, updatedAt: dbNow() })
    .where(and(eq(scenario.id, s.id), eq(scenario.version, expected)))
    .returning({ version: scenario.version });
  if (!row) {
    libraryLog().warn(
      {
        event: "library.conflict",
        userId: actor.userId,
        bookId: owned.id,
        target: "scenario",
        scenarioId: s.id,
      },
      "scenario changed elsewhere",
    );
    throw new Conflict("scenario");
  }
  libraryLog().info(
    {
      event: "scenario.saved",
      userId: actor.userId,
      bookId: owned.id,
      scenarioId: s.id,
      section: which,
      version: row.version,
      chars: textLength(doc),
    },
    "scenario saved",
  );
  return row;
}

/** Deletes a scenario (refused for a base that still has periods); its spots go with it. */
export async function deleteScenario(
  actor: Actor,
  bookId: unknown,
  scenarioId: unknown,
): Promise<void> {
  await withBook(actor, bookId, "library.scenario.delete", async (tx, owned) => {
    const s = await childIn(tx, scenario, owned.id, scenarioId);
    const [periods] = await tx
      .select({ n: count() })
      .from(scenario)
      .where(eq(scenario.baseId, s.id));
    if ((periods?.n ?? 0) > 0) {
      libraryLog().warn(
        {
          event: "scenario.delete.refused",
          userId: actor.userId,
          bookId: owned.id,
          scenarioId: s.id,
          periods: periods?.n,
        },
        "base has periods",
      );
      throw new BookValidationError("Delete or move this place's periods first.");
    }
    await tx.delete(scenario).where(eq(scenario.id, s.id));
    await writeOrder(tx, scenario, await scenarioIds(tx, owned.id));
    libraryLog().info(
      { event: "scenario.deleted", userId: actor.userId, bookId: owned.id, scenarioId: s.id },
      "scenario deleted",
    );
  });
}

export interface ScenarioListItem {
  id: string;
  key: string;
  kind: ScenarioKind;
  baseId: string | null;
  place: string;
  period: string | null;
}

export async function listScenarios(actor: Actor, bookId: unknown): Promise<ScenarioListItem[]> {
  const owned = await ownedBook(actor, bookId, "library.scenario.list");
  return getDb()
    .select({
      id: scenario.id,
      key: scenario.key,
      kind: scenario.kind,
      baseId: scenario.baseId,
      place: scenario.place,
      period: scenario.period,
    })
    .from(scenario)
    .where(eq(scenario.bookId, owned.id))
    .orderBy(asc(scenario.key));
}

export interface SpotView {
  id: string;
  key: string;
  body: RichDoc;
}

export interface ScenarioView extends ScenarioListItem {
  truthLine: string;
  usedBy: string;
  body: RichDoc;
  traps: RichDoc;
  established: RichDoc;
  version: number;
  spots: SpotView[];
}

export async function getScenario(
  actor: Actor,
  bookId: unknown,
  scenarioId: unknown,
): Promise<ScenarioView> {
  const owned = await ownedBook(actor, bookId, "library.scenario.get");
  const db = getDb();
  const s = await childIn(db, scenario, owned.id, scenarioId);
  const spots = await db
    .select({ id: scenarioSpot.id, key: scenarioSpot.key, body: scenarioSpot.body })
    .from(scenarioSpot)
    .where(eq(scenarioSpot.scenarioId, s.id))
    .orderBy(asc(scenarioSpot.position));
  return {
    id: s.id,
    key: s.key,
    kind: s.kind,
    baseId: s.baseId,
    place: s.place,
    period: s.period,
    truthLine: s.truthLine,
    usedBy: s.usedBy,
    body: s.body,
    traps: s.traps,
    established: s.established,
    version: s.version,
    spots,
  };
}

// ------------------------------------------------------------------ spots

const spotIds = async (db: Db, scenarioId: string) =>
  (
    await db
      .select({ id: scenarioSpot.id })
      .from(scenarioSpot)
      .where(eq(scenarioSpot.scenarioId, scenarioId))
      .orderBy(asc(scenarioSpot.position))
  ).map((r) => r.id);

const DUPLICATE_SPOT = "This scenario already has a spot with that key.";

async function spotIn(db: Db, bookId: string, spotId: unknown) {
  return childIn(db, scenarioSpot, bookId, spotId);
}

export async function createSpot(
  actor: Actor,
  bookId: unknown,
  scenarioId: unknown,
  input: { key?: unknown; body?: unknown },
): Promise<{ id: string }> {
  const key = SlugKey.parse(input.key);
  const body = input.body === undefined ? emptyDoc() : lib(input.body, MAX_CHARS.spot);
  return withBook(actor, bookId, "library.spot.create", async (tx, owned) => {
    const s = await childIn(tx, scenario, owned.id, scenarioId);
    const ids = await spotIds(tx, s.id);
    checkLimit(ids.length, LIBRARY_LIMITS.spotsPerScenario, "spots", "spots in a scenario");
    try {
      const [row] = await tx
        .insert(scenarioSpot)
        .values({ scenarioId: s.id, bookId: owned.id, key, body, position: ids.length })
        .returning({ id: scenarioSpot.id });
      if (!row) throw new Error("spot insert returned nothing");
      libraryLog().info(
        {
          event: "scenario.spot.created",
          userId: actor.userId,
          bookId: owned.id,
          scenarioId: s.id,
          spotId: row.id,
        },
        "spot created",
      );
      return row;
    } catch (err) {
      if (isUniqueViolation(err, "scenario_spot_key_uq"))
        throw new BookValidationError(DUPLICATE_SPOT, "key");
      throw err;
    }
  });
}

export async function updateSpot(
  actor: Actor,
  bookId: unknown,
  spotId: unknown,
  input: { key?: unknown; body?: unknown },
): Promise<void> {
  await withBook(actor, bookId, "library.spot.update", async (tx, owned) => {
    const spot = await spotIn(tx, owned.id, spotId);
    const set: Partial<typeof scenarioSpot.$inferInsert> = {};
    if (input.key !== undefined) set.key = SlugKey.parse(input.key);
    if (input.body !== undefined) set.body = lib(input.body, MAX_CHARS.spot);
    try {
      await tx.update(scenarioSpot).set(set).where(eq(scenarioSpot.id, spot.id));
    } catch (err) {
      if (isUniqueViolation(err, "scenario_spot_key_uq"))
        throw new BookValidationError(DUPLICATE_SPOT, "key");
      throw err;
    }
    libraryLog().info(
      { event: "scenario.spot.updated", userId: actor.userId, bookId: owned.id, spotId: spot.id },
      "spot updated",
    );
  });
}

export async function moveSpot(
  actor: Actor,
  bookId: unknown,
  spotId: unknown,
  direction: unknown,
): Promise<void> {
  const dir = MoveDirection.parse(direction);
  await withBook(actor, bookId, "library.spot.move", async (tx, owned, ctx) => {
    const spot = await spotIn(tx, owned.id, spotId);
    const order = moveWithin(await spotIds(tx, spot.scenarioId), spot.id, dir);
    if (!order) return ctx.unchanged();
    await writeOrder(tx, scenarioSpot, order);
  });
}

export async function deleteSpot(actor: Actor, bookId: unknown, spotId: unknown): Promise<void> {
  await withBook(actor, bookId, "library.spot.delete", async (tx, owned) => {
    const spot = await spotIn(tx, owned.id, spotId);
    await tx.delete(scenarioSpot).where(eq(scenarioSpot.id, spot.id));
    await writeOrder(tx, scenarioSpot, await spotIds(tx, spot.scenarioId));
    libraryLog().info(
      { event: "scenario.spot.deleted", userId: actor.userId, bookId: owned.id, spotId: spot.id },
      "spot deleted",
    );
  });
}

export type SpotLookup =
  | { found: true; scenarioId: string; spotId: string; body: RichDoc }
  | { found: false; reason: "bad-ref" | "no-scenario" | "no-spot" };

/** Resolves `scenario-key#spot-key` within the book (scene cards use it from E05). */
export async function resolveSpot(
  actor: Actor,
  bookId: unknown,
  ref: unknown,
): Promise<SpotLookup> {
  const owned = await ownedBook(actor, bookId, "library.spot.resolve");
  if (typeof ref !== "string") return { found: false, reason: "bad-ref" };
  const [scenarioKey, spotKey, ...rest] = ref.trim().split("#");
  if (
    rest.length > 0 ||
    !ScenarioKey.safeParse(scenarioKey).success ||
    !SlugKey.safeParse(spotKey).success
  )
    return { found: false, reason: "bad-ref" };
  const db = getDb();
  const [s] = await db
    .select({ id: scenario.id })
    .from(scenario)
    .where(and(eq(scenario.bookId, owned.id), eq(scenario.key, scenarioKey ?? "")));
  if (!s) return { found: false, reason: "no-scenario" };
  const [spot] = await db
    .select({ id: scenarioSpot.id, body: scenarioSpot.body })
    .from(scenarioSpot)
    .where(and(eq(scenarioSpot.scenarioId, s.id), eq(scenarioSpot.key, spotKey ?? "")));
  if (!spot) return { found: false, reason: "no-spot" };
  return { found: true, scenarioId: s.id, spotId: spot.id, body: spot.body };
}

// ------------------------------------------------------------------ colour script

export interface ColourRowView {
  id: string;
  scenarioId: string | null;
  scenarioKey: string | null;
  label: string;
  chapters: string;
  dominant: string;
  accent: string;
  light: string;
  air: string;
  feeling: string;
  note: string;
}

export async function getColourScript(
  actor: Actor,
  bookId: unknown,
): Promise<{ curve: RichDoc; version: number; rows: ColourRowView[] }> {
  const owned = await ownedBook(actor, bookId, "library.colour.get");
  const db = getDb();
  const [[cs], rows] = await Promise.all([
    db
      .select({ curve: colourScript.curve, version: colourScript.version })
      .from(colourScript)
      .where(eq(colourScript.bookId, owned.id)),
    db
      .select({
        id: colourScriptRow.id,
        scenarioId: colourScriptRow.scenarioId,
        scenarioKey: scenario.key,
        label: colourScriptRow.label,
        chapters: colourScriptRow.chapters,
        dominant: colourScriptRow.dominant,
        accent: colourScriptRow.accent,
        light: colourScriptRow.light,
        air: colourScriptRow.air,
        feeling: colourScriptRow.feeling,
        note: colourScriptRow.note,
      })
      .from(colourScriptRow)
      .leftJoin(scenario, eq(scenario.id, colourScriptRow.scenarioId))
      .where(eq(colourScriptRow.bookId, owned.id))
      .orderBy(asc(colourScriptRow.position)),
  ]);
  return { curve: cs?.curve ?? emptyDoc(), version: cs?.version ?? 0, rows };
}

/** Versioned save of the curve; version 0 creates the colour script. */
export async function saveColourCurve(
  actor: Actor,
  bookId: unknown,
  body: unknown,
  version: unknown,
): Promise<{ version: number }> {
  const expected = z.literal(0).or(Version).parse(version);
  const doc = lib(body, MAX_CHARS.curve);
  return withBook(actor, bookId, "library.colour.save", async (tx, owned) => {
    const [row] =
      expected === 0
        ? await tx
            .insert(colourScript)
            .values({ bookId: owned.id, curve: doc })
            .onConflictDoNothing()
            .returning({ version: colourScript.version })
        : await tx
            .update(colourScript)
            .set({ curve: doc, version: sql`${colourScript.version} + 1` })
            .where(and(eq(colourScript.bookId, owned.id), eq(colourScript.version, expected)))
            .returning({ version: colourScript.version });
    if (!row) throw new Conflict("colour-script");
    libraryLog().info(
      {
        event: "colour_script.saved",
        userId: actor.userId,
        bookId: owned.id,
        version: row.version,
      },
      "colour script saved",
    );
    return row;
  });
}

const rowIds = async (db: Db, bookId: string) =>
  (
    await db
      .select({ id: colourScriptRow.id })
      .from(colourScriptRow)
      .where(eq(colourScriptRow.bookId, bookId))
      .orderBy(asc(colourScriptRow.position))
  ).map((r) => r.id);

async function scenarioOrNone(db: Db, bookId: string, id: unknown): Promise<string | null> {
  if (id === "" || id === null || id === undefined) return null;
  return (await childIn(db, scenario, bookId, id)).id;
}

export async function addColourRow(
  actor: Actor,
  bookId: unknown,
  input: Record<string, unknown> & { scenarioId?: unknown },
): Promise<{ id: string }> {
  const fields = ColourRowFields.parse(fillRow(input));
  return withBook(actor, bookId, "library.colour.row.add", async (tx, owned) => {
    const scenarioId = await scenarioOrNone(tx, owned.id, input.scenarioId);
    const ids = await rowIds(tx, owned.id);
    checkLimit(ids.length, LIBRARY_LIMITS.colourRows, "colour-rows", "colour script rows");
    const [row] = await tx
      .insert(colourScriptRow)
      .values({ bookId: owned.id, scenarioId, ...fields, position: ids.length })
      .returning({ id: colourScriptRow.id });
    if (!row) throw new Error("row insert returned nothing");
    libraryLog().info(
      { event: "colour_script.row.created", userId: actor.userId, bookId: owned.id, rowId: row.id },
      "colour row added",
    );
    return row;
  });
}

const fillRow = (input: Record<string, unknown>) =>
  Object.fromEntries(
    ["label", "chapters", "dominant", "accent", "light", "air", "feeling", "note"].map((k) => [
      k,
      input[k] ?? "",
    ]),
  );

export async function updateColourRow(
  actor: Actor,
  bookId: unknown,
  rowId: unknown,
  input: Record<string, unknown> & { scenarioId?: unknown },
): Promise<void> {
  const fields = ColourRowFields.parse(fillRow(input));
  await withBook(actor, bookId, "library.colour.row.update", async (tx, owned) => {
    const r = await childIn(tx, colourScriptRow, owned.id, rowId);
    const scenarioId = await scenarioOrNone(tx, owned.id, input.scenarioId);
    await tx
      .update(colourScriptRow)
      .set({ ...fields, scenarioId })
      .where(eq(colourScriptRow.id, r.id));
    libraryLog().info(
      { event: "colour_script.row.updated", userId: actor.userId, bookId: owned.id, rowId: r.id },
      "colour row updated",
    );
  });
}

export async function moveColourRow(
  actor: Actor,
  bookId: unknown,
  rowId: unknown,
  direction: unknown,
): Promise<void> {
  const dir = MoveDirection.parse(direction);
  await withBook(actor, bookId, "library.colour.row.move", async (tx, owned, ctx) => {
    const r = await childIn(tx, colourScriptRow, owned.id, rowId);
    const order = moveWithin(await rowIds(tx, owned.id), r.id, dir);
    if (!order) return ctx.unchanged();
    await writeOrder(tx, colourScriptRow, order);
  });
}

export async function deleteColourRow(
  actor: Actor,
  bookId: unknown,
  rowId: unknown,
): Promise<void> {
  await withBook(actor, bookId, "library.colour.row.delete", async (tx, owned) => {
    const r = await childIn(tx, colourScriptRow, owned.id, rowId);
    await tx.delete(colourScriptRow).where(eq(colourScriptRow.id, r.id));
    await writeOrder(tx, colourScriptRow, await rowIds(tx, owned.id));
    libraryLog().info(
      { event: "colour_script.row.deleted", userId: actor.userId, bookId: owned.id, rowId: r.id },
      "colour row deleted",
    );
  });
}
