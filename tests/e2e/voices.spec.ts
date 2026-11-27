import { expect, test, type Page } from "@playwright/test";
import { signInAs } from "./sign-in";

test.describe.configure({ mode: "serial" });

const EMAIL = `voices-${Date.now()}@example.com`;
let bookPath = "";

const panel = (page: Page) => page.getByRole("complementary", { name: "Writing styles" });

async function openNew(page: Page, title: string) {
  const summary = page
    .locator("details.p-new > summary", { hasText: new RegExp(`^${title}$`) })
    .first();
  if ((await summary.locator("xpath=..").getAttribute("open")) === null) await summary.click();
}

async function part(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Voice parts" })
    .getByRole("link", { name, exact: true })
    .click();
}

async function createVoice(page: Page, type: string, code: string, name: string) {
  await openNew(page, "New voice");
  const form = page.getByRole("form", { name: "New voice" });
  await form.getByLabel("Type").selectOption({ label: type });
  await form.getByLabel("Id").fill(code);
  await form.getByLabel("Name").fill(name);
  await form.getByRole("button", { name: "Create voice" }).click();
}

test("Writing styles opens on Voices, empty", async ({ page }) => {
  await signInAs(page, EMAIL);
  await page.getByRole("link", { name: "New book" }).click();
  await page.getByLabel("Title").fill("A River Town");
  await page.getByRole("button", { name: "Create book" }).click();
  await expect(page).toHaveURL(/\/books\/[0-9a-f-]{36}/);
  bookPath = /\/books\/[0-9a-f-]{36}/.exec(new URL(page.url()).pathname)?.[0] ?? "";
  await page
    .getByRole("navigation", { name: "Book" })
    .getByRole("link", { name: "Writing styles" })
    .click();
  await expect(page).toHaveURL(/\/styles\/voices$/);
  await expect(page.getByRole("link", { name: "Writing styles" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText("No voices yet.").first()).toBeVisible();
  await panel(page).getByRole("link", { name: "Author Library" }).click();
  await expect(page.getByText("No reference authors yet.")).toBeVisible();
});

test("voices: create, refuse a bad id, set a dimension, rules, layer, versions", async ({
  page,
}) => {
  await signInAs(page, EMAIL, `${bookPath}/styles/voices`);
  await createVoice(page, "Character speech", "LUZIA-SPEECH", "Luzia");
  await expect(page.getByRole("form", { name: "New voice" }).getByRole("status")).toContainText(
    "CHAR-LUZIA-SPEECH",
  );
  await page.getByRole("form", { name: "New voice" }).getByLabel("Id").fill("CHAR-LUZIA-SPEECH");
  await page
    .getByRole("form", { name: "New voice" })
    .getByRole("button", { name: "Create voice" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "CHAR-LUZIA-SPEECH" })).toBeVisible();

  await createVoice(page, "Narrator", "NARR-KING", "Narrator King");
  await expect(page.getByRole("heading", { level: 1, name: "NARR-KING" })).toBeVisible();
  await expect(panel(page).getByRole("link", { name: /NARR-KING · draft/ })).toHaveAttribute(
    "aria-current",
    "true",
  );

  // Profile: set 8 Sensory detail (3, range 2–4) and move its base to 4.
  await page.getByRole("button", { name: "Set Sensory detail" }).click();
  const d8 = page.getByTestId("dim-8");
  await expect(d8.locator(".val")).toHaveText("3 (2–4)");
  await d8.getByRole("slider").focus();
  await page.keyboard.press("ArrowRight");
  await expect(d8.locator(".val")).toHaveText("4 (3–5)");
  await expect(page.locator("summary", { hasText: "B. Language" })).toContainText("1/4 set");
  await page.getByRole("button", { name: "Set Scene opening" }).click();
  await expect(page.getByTestId("dim-28").locator(".val")).toHaveText("3 (2–4)");
  await page.reload();
  await expect(page.getByTestId("dim-8").locator(".val")).toHaveText("4 (3–5)");

  // Rules: a rule whose title looks like a script stays text; references with weights.
  await part(page, "Rules");
  await openNew(page, "Add a rule");
  const addRule = page.getByRole("form", { name: "Add to Voice rules" });
  await addRule.getByLabel("Rule").fill("<script>alert(1)</script> Short sentences");
  await addRule.getByLabel("Do", { exact: true }).fill("Cut at the verb.");
  await addRule.getByRole("button", { name: "Add rule" }).click();
  await expect(page.locator(".v-rules strong").first()).toHaveText(
    "<script>alert(1)</script> Short sentences",
  );
  for (const [name, weight] of [
    ["Stephen King", "50"],
    ["Hemingway", "30"],
  ] as const) {
    await openNew(page, "Add");
    const form = page.getByRole("form", { name: "Add to Reference authors (core)" });
    await form.getByLabel("Name").fill(name);
    await form.getByLabel("Weight %").fill(weight);
    await form.getByRole("button", { name: "Add" }).click();
    await expect(page.locator(".v-refs strong", { hasText: name })).toBeVisible();
  }
  await expect(page.getByTestId("voice-references-total")).toContainText("Total 80 %");
  await expect(page.getByTestId("voice-references-total")).toContainText("do not add up to 100");

  // EN layer: an offset and a texture target; a bad target is refused.
  await part(page, "EN");
  const off = page.getByRole("form", { name: "Add an offset to EN" });
  await off.getByLabel("Dimension").selectOption({ label: "4 Orality" });
  await off.getByLabel("Reason").fill("told aloud");
  await off.getByRole("button", { name: "Add offset" }).click();
  await expect(page.locator(".v-list .pid", { hasText: "4 Orality +1" })).toBeVisible();
  await openNew(page, "Add a target");
  const tgt = page.getByRole("form", { name: "Add a texture target to EN" });
  await tgt.getByLabel("Measure").selectOption({ label: "Sentence length: average (words)" });
  await tgt.getByLabel("Target", { exact: true }).fill("14.2");
  await tgt.getByLabel("Range from").fill("15");
  await tgt.getByLabel("to", { exact: true }).fill("17");
  await tgt.getByRole("button", { name: "Add target" }).click();
  await expect(tgt.getByRole("status")).toContainText("The range must contain the target");
  await tgt.getByLabel("Range from").fill("11");
  await tgt.getByRole("button", { name: "Add target" }).click();
  await expect(
    page.locator(".lib-table tbody th", { hasText: "Sentence length: average (words)" }),
  ).toBeVisible();

  // Versions: 0.1, then a change, then 0.2 with the dimension diff.
  const save = page.getByRole("form", { name: "Save version" });
  await save.getByLabel("Change-log line").fill("First profile");
  await save.getByRole("button", { name: "Save version" }).click();
  await expect(page.getByTestId("voice-version")).toHaveText("0.1");
  await part(page, "Profile");
  await page.getByRole("button", { name: "Set Sentence length and rhythm" }).click();
  await expect(page.getByTestId("dim-5").locator(".val")).toHaveText("3 (2–4)");
  await page.reload();
  await expect(page.locator(".chip.warn", { hasText: "changed since 0.1" })).toBeVisible();
  await page
    .getByRole("form", { name: "Save version" })
    .getByLabel("Change-log line")
    .fill("Sentence length");
  await page
    .getByRole("form", { name: "Save version" })
    .getByRole("button", { name: "Save version" })
    .click();
  await expect(page.getByTestId("voice-version")).toHaveText("0.2");
  await part(page, "History");
  const history = page.locator(".v-history > li");
  await expect(history.first()).toContainText("0.2");
  await expect(history.first()).toContainText("5 Sentence length and rhythm: not set → 3 (2–4)");
  await expect(history.nth(1)).toContainText("First profile");
});

test("author-library: add an author with scores", async ({ page }) => {
  await signInAs(page, EMAIL, `${bookPath}/styles/authors?sel=new`);
  const form = page.getByRole("form", { name: "Reference author" });
  await form.getByLabel("Name").fill("Stephen King");
  await form.getByLabel("Work").fill("The Body");
  await form.getByLabel("1. Narrative distance").selectOption("4");
  await form.getByLabel("Narrative distance: reason").fill("close on the boys");
  await form.getByLabel("4. Orality").selectOption("5");
  await form.getByRole("button", { name: "Add author" }).click();
  await expect(panel(page).getByRole("link", { name: /Stephen King/ })).toContainText(
    "The Body · 2 of 31 scores",
  );
});

test("chapter-writing-style: voice, tuning, override with a reason", async ({ page }) => {
  await signInAs(page, EMAIL, bookPath);
  const add = page.getByRole("complementary").getByRole("button", { name: "Add chapter" });
  await page.getByLabel("Title (EN)").first().fill("Good Teeth");
  await add.click();
  await page.getByTestId("chapter-01").getByRole("link").click();
  await page
    .getByLabel("Voice", { exact: true })
    .selectOption({ label: "NARR-KING · Narrator King" });
  await expect(page.getByLabel("Voice", { exact: true })).not.toContainText("CHAR-LUZIA-SPEECH");
  await page.getByRole("button", { name: "Use voice" }).click();
  await expect(page.getByTestId("chapter-01")).toContainText("NARR-KING");

  const d8 = page.getByTestId("tune-8");
  await d8.getByRole("slider").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("tuning-line")).toHaveText("Tuning: Sensory detail -1");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(d8.getByRole("status")).toContainText("Limited to 3–5 in a chapter");

  await d8.getByLabel("Override the voice's range").check();
  await d8.getByRole("slider").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(d8.getByRole("status")).toContainText("Write a reason");
  await page.getByRole("textbox", { name: "Reason for the tuning" }).fill("A cold opening");
  await page.getByRole("button", { name: "Save reason" }).click();
  await expect(
    page.getByRole("form", { name: "Reason for the tuning" }).getByRole("status"),
  ).toHaveText("Saved.");
  await page.reload();
  const again = page.getByTestId("tune-8");
  await again.getByLabel("Override the voice's range").check();
  await again.getByRole("slider").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(again.locator(".chip.warn")).toHaveText("outside the range");
  await expect(page.getByTestId("tune-28").locator('input[type="range"]')).toBeDisabled();
  await expect(page.getByTestId("tune-28")).toContainText("Scene cards set this dimension");
});

test("character-bible: the speech-voice code links to the voice", async ({ page }) => {
  await signInAs(page, EMAIL, `${bookPath}/library/characters`);
  await openNew(page, "New entry");
  await page.getByRole("form", { name: "New entry" }).getByLabel("Name").fill("Luzia");
  await page.getByRole("button", { name: "Create entry" }).click();
  await page.getByText("Name, kind, stages, voice and chapters").click();
  await page.getByLabel("Speech voice code").fill("CHAR-LUZIA-SPEECH");
  await page
    .getByRole("form", { name: "Entry details" })
    .getByRole("button", { name: "Save" })
    .click();
  await page.getByTestId("speech-voice-link").click();
  await expect(page.getByRole("heading", { level: 1, name: "CHAR-LUZIA-SPEECH" })).toBeVisible();
  await expect(page.getByText("Used in")).toContainText("Luzia");
});
