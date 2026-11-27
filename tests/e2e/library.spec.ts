import { expect, test, type Page } from "@playwright/test";
import { signInAs } from "./sign-in";

test.describe.configure({ mode: "serial" });

const EMAIL = `library-${Date.now()}@example.com`;
let library = "";
let fileUrl = "";

/** Opens a section from the Library's switcher in the panel. */
async function section(page: Page, name: string) {
  await page
    .getByRole("complementary", { name: "Library" })
    .getByRole("navigation", { name: "Library sections" })
    .getByRole("link", { name })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Opens a collapsed "New …" form in the panel. */
async function openNew(page: Page, title: string) {
  const summary = page.locator("details.p-new > summary", { hasText: title });
  if ((await summary.locator("xpath=..").getAttribute("open")) === null) await summary.click();
}

test("the Library tab opens on Research", async ({ page }) => {
  await signInAs(page, EMAIL);
  await page.getByRole("link", { name: "New book" }).click();
  await page.getByLabel("Title").fill("A River Town");
  await page.getByRole("button", { name: "Create book" }).click();
  await page
    .getByRole("navigation", { name: "Book" })
    .getByRole("link", { name: "Library" })
    .click();
  await expect(page).toHaveURL(/\/library\/research$/);
  await expect(page.getByRole("link", { name: "Library", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("heading", { level: 1, name: "Research" })).toBeVisible();
  library = new URL(page.url()).pathname.replace(/\/research$/, "");
});

test("research: a written document keeps its table and link", async ({ page }) => {
  await signInAs(page, EMAIL, `${library}/research`);
  await openNew(page, "New folder");
  await page.getByRole("form", { name: "New folder" }).getByLabel("Name").fill("sources");
  await page.getByRole("button", { name: "Create folder" }).click();
  await expect(page.getByRole("link", { name: "sources/" })).toBeVisible();

  await page.getByRole("link", { name: "sources/" }).click();
  await openNew(page, "New document");
  await page.getByRole("form", { name: "New document" }).getByLabel("Title").fill("Freed rights");
  await page.getByRole("button", { name: "Create document" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Freed rights" })).toBeVisible();
  await expect(page.locator(".eyebrow")).toContainText("sources");

  const editor = page.locator(".tiptap");
  await editor.click();
  await page.keyboard.type("Rights after the 1871 law.");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Table" }).click();
  await page.locator(".tiptap table th").first().click();
  await page.keyboard.type("Proving freedom");
  await expect(page.locator(".tiptap table")).toContainText("Proving freedom");
  // Paste below the table.
  await page.locator(".tiptap > p").last().click();
  // A pasted link: the javascript: one arrives as plain text, the https one stays.
  await editor.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData(
      "text/html",
      '<p><a href="javascript:alert(1)">bad</a> <a href="https://example.org/law">the law</a></p>',
    );
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }));
  });
  await expect(page.locator("#research-doc-status")).toHaveText("Saved");

  await page.reload();
  await expect(page.locator(".tiptap table")).toContainText("Proving freedom");
  await expect(page.locator('.tiptap a[href="https://example.org/law"]')).toBeVisible();
  await expect(page.locator('.tiptap a[href^="javascript"]')).toHaveCount(0);
});

test("research: upload a PDF and an image, preview both; an SVG is refused", async ({ page }) => {
  await signInAs(page, EMAIL, `${library}/research`);
  await openNew(page, "Upload a PDF or image");
  const upload = page.getByRole("form", { name: "Upload a file" });

  await upload.getByLabel("File").setInputFiles("tests/fixtures/files/evil.svg");
  await upload.getByRole("button", { name: "Upload" }).click();
  await expect(upload.getByRole("status")).toContainText("can't be uploaded");

  await upload.getByLabel("File").setInputFiles("tests/fixtures/files/sample.pdf");
  await upload.getByRole("button", { name: "Upload" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "sample" })).toBeVisible();
  await expect(page.locator(".meta")).toContainText("PDF");
  const frame = page.locator("iframe.pdf-frame");
  await expect(frame).toBeVisible();
  fileUrl = (await frame.getAttribute("src")) ?? "";
  const pdf = await page.request.get(fileUrl);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["x-content-type-options"]).toBe("nosniff");

  await openNew(page, "Upload a PDF or image");
  await page
    .getByRole("form", { name: "Upload a file" })
    .getByLabel("File")
    .setInputFiles("tests/fixtures/files/sample.png");
  await page
    .getByRole("form", { name: "Upload a file" })
    .getByRole("button", { name: "Upload" })
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "sample" })).toBeVisible();
  const img = page.locator("img.preview-img");
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("link", { name: "Download" })).toHaveAttribute("href", /download=1$/);
});

test("characters and continuity: an entry, its fact, and the filter", async ({ page }) => {
  await signInAs(page, EMAIL, `${library}/characters`);
  await expect(page.getByRole("heading", { level: 1, name: "Character Bible" })).toBeVisible();
  await openNew(page, "New entry");
  await page.getByRole("form", { name: "New entry" }).getByLabel("Name").fill("Luzia");
  await page.getByRole("button", { name: "Create entry" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Luzia" })).toBeVisible();

  await page.locator("details.card > summary").click();
  const details = page.getByRole("form", { name: "Entry details" });
  await details.getByLabel("Speech voice code").fill("luzia");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByRole("status")).toContainText("Capital letters");
  // The refused value stays in the field.
  await expect(details.getByLabel("Speech voice code")).toHaveValue("luzia");
  await details.getByLabel("Speech voice code").fill("CHAR-LUZIA");
  await details.getByLabel("Names by stage").fill("Childhood: Lulu");
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details.getByRole("status")).toHaveText("Saved.");
  await expect(page.locator(".meta")).toContainText("CHAR-LUZIA");

  await section(page, "Continuity");
  await openNew(page, "New fact");
  const fact = page.getByRole("form", { name: "New fact" });
  await fact.getByLabel("Character").selectOption({ label: "Luzia" });
  await fact.getByLabel("Fact").fill("Luzia has a scar on her left hand.");
  await fact.getByLabel("Paragraphs").fill("01.003, 01.017");
  await fact.getByRole("button", { name: "Add fact" }).click();
  await expect(page.getByTestId("fact")).toContainText("Luzia has a scar");
  await expect(page.getByTestId("fact")).toContainText("01.017");

  await page.getByLabel("Category", { exact: true }).first().selectOption("money");
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByText("No facts match this filter.")).toBeVisible();
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page.getByTestId("fact")).toHaveCount(1);

  await section(page, "Characters");
  await page.getByRole("link", { name: /Luzia/ }).click();
  await expect(page.locator("section", { hasText: "Continuity" })).toContainText(
    "Luzia has a scar",
  );
});

test("scenarios, spots and the colour script", async ({ page }) => {
  await signInAs(page, EMAIL, `${library}/scenarios`);
  const form = page.getByRole("form", { name: "New scenario" });
  await form.getByLabel("Key").fill("Cachoeira 1868");
  await form.getByLabel("Place").fill("Cachoeira");
  await form.getByRole("button", { name: "Create scenario" }).click();
  await expect(form.getByRole("status")).toContainText("Lowercase");
  await form.getByLabel("Key").fill("cachoeira");
  await form.getByRole("button", { name: "Create scenario" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cachoeira" })).toBeVisible();

  const spot = page.getByRole("form", { name: "Add a spot" });
  await spot.getByLabel("Key").fill("quay");
  await spot.getByLabel("Description").fill("The river front.");
  await spot.getByRole("button", { name: "Add spot" }).click();
  await expect(page.getByTestId("spot")).toContainText("cachoeira#quay");

  // The three sections share one version: switching right after typing saves both.
  await page.locator(".doc .tiptap").click();
  await page.keyboard.type("A river town.");
  await page.getByRole("link", { name: "Anachronism traps" }).click();
  await page.locator(".doc .tiptap").click();
  await page.keyboard.type("No bridge until 1885.");
  await expect(page.locator("#scenario-section-status")).toHaveText("Saved");
  await page.getByRole("link", { name: "Description" }).click();
  await expect(page.locator(".doc .tiptap")).toContainText("A river town.");
  await expect(page.locator("#scenario-section-status")).toHaveText("Saved");

  await section(page, "Colour script");
  const row = page.getByRole("form", { name: "Add a row" });
  await row.getByLabel("Scenario").selectOption({ label: "cachoeira" });
  await row.getByLabel("Dominant colour").fill("river brown");
  await row.getByRole("button", { name: "Add row" }).click();
  await expect(page.getByTestId("colour-row")).toContainText("river brown");
});

test("lexicon: key suggested from the word, notes per language, search", async ({ page }) => {
  await signInAs(page, EMAIL, `${library}/lexicon`);
  const form = page.getByRole("form", { name: "New entry" });
  await form.getByLabel("Word or saying").pressSequentially("Capitão do mato");
  await expect(form.getByLabel("Key")).toHaveValue("capitao-do-mato");
  await form.getByLabel("Note in English").fill("A slave catcher.");
  await form.getByRole("button", { name: "Add entry" }).click();
  await expect(page.getByTestId("lexicon-words")).toContainText("A slave catcher.");

  await page.getByRole("link", { name: "Done" }).click();
  const next = page.getByRole("form", { name: "New entry" });
  await next.getByLabel("Word or saying").fill("Senzala");
  await next.getByLabel("Key").fill("senzala");
  await next.getByRole("button", { name: "Add entry" }).click();
  await expect(page.getByTestId("lexicon-words").locator("tbody tr")).toHaveCount(2);

  await page.getByRole("searchbox", { name: "Search keys and words" }).fill("capit");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId("lexicon-words").locator("tbody tr")).toHaveCount(1);
  await expect(page.getByTestId("lexicon-words")).toContainText("capitao-do-mato");
});

test("another author gets not found for this library and its files", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signInAs(page, `other-${Date.now()}@example.com`, `${library}/research`);
  await expect(page.getByText(/could not be found|404/i).first()).toBeVisible();
  expect(fileUrl).toMatch(/^\/api\/books\/.+\/files\//);
  expect((await page.request.get(fileUrl)).status()).toBe(404);
  // Signed out: 401.
  const anon = await (await browser.newContext()).newPage();
  expect((await anon.request.get(fileUrl)).status()).toBe(401);
});
