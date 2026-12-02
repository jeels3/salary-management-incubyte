import { randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

function randomSyntheticCurrencyCode(): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  return `Q${letters[randomInt(26)]}${letters[randomInt(26)]}`;
}

test("manage currencies and FX rates end-to-end: protect, add currency, validate rates, select latest <= periodEnd, and test USD conversion", async ({ page }, testInfo) => {
  const suffix = randomUUID().slice(0, 6).toLowerCase();
  const hrEmail = `hr-fx-${suffix}@example.test`;
  const password = "Synthetic-HR-Password1!";
  const customCurrency = randomSyntheticCurrencyCode();
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/fx-rates");
  await expect(page).toHaveURL(/\/login$/);

  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page).toHaveURL(/\/register$/);
  await page.getByLabel("Email address").fill(hrEmail);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toHaveText("Your account is ready. Sign in to continue.");

  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/analytics$/);

  await page.getByRole("link", { name: "FX Rates", exact: true }).click();
  await expect(page).toHaveURL(/\/fx-rates$/);
  await expect(page.getByRole("heading", { name: "Currencies and FX rates" })).toBeVisible();

  const currencySection = page.getByRole("region", { name: "Supported currencies" });
  await currencySection.getByLabel("Currency code").fill(customCurrency);
  await currencySection.getByLabel("Currency name").fill(`Synthetic ${customCurrency}`);
  await selectDropdownOption(page, currencySection, "Decimal precision", "2 decimals");
  await currencySection.getByRole("button", { name: "Add currency" }).click();
  await expect(currencySection.getByRole("row", { name: new RegExp(customCurrency) })).toBeVisible();

  const rateSection = page.getByRole("region", { name: "Exchange rates" });
  await selectDropdownOption(page, rateSection, "Currency", new RegExp(`^${customCurrency} —`));
  await rateSection.getByLabel("Rate per USD").fill("0");
  await rateSection.getByLabel("Effective date").fill("2026-01-15");
  await rateSection.getByRole("button", { name: "Save rate" }).click();
  await expect(rateSection.getByRole("alert")).toContainText("greater than zero");

  await rateSection.getByLabel("Rate per USD").fill("84");
  await rateSection.getByLabel("Effective date").fill("2026-01-15");
  await rateSection.getByRole("button", { name: "Save rate" }).click();
  await expect(rateSection.getByRole("row", { name: new RegExp(`${customCurrency}.*84`) })).toBeVisible();

  await rateSection.getByLabel("Rate per USD").fill("85");
  await rateSection.getByLabel("Effective date").fill("2026-01-31");
  await rateSection.getByRole("button", { name: "Save rate" }).click();
  await expect(rateSection.getByRole("row", { name: new RegExp(`${customCurrency}.*85`) })).toBeVisible();

  await rateSection.getByLabel("Rate per USD").fill("86");
  await rateSection.getByLabel("Effective date").fill("2026-02-01");
  await rateSection.getByRole("button", { name: "Save rate" }).click();
  await expect(rateSection.getByRole("row", { name: new RegExp(`${customCurrency}.*86`) })).toBeVisible();

  await rateSection.getByLabel("Rate per USD").fill("85.5");
  await rateSection.getByLabel("Effective date").fill("2026-01-31");
  await rateSection.getByRole("button", { name: "Save rate" }).click();
  await expect(rateSection.getByRole("alert")).toContainText("already exists");

  const convertSection = page.getByRole("region", { name: "USD conversion tester" });
  await selectDropdownOption(page, convertSection, "Currency", new RegExp(`^${customCurrency} —`));
  await convertSection.getByLabel("Local amount").fill("85000");
  await convertSection.getByLabel("As-of date").fill("2026-01-31");
  await convertSection.getByRole("button", { name: "Convert to USD" }).click();
  await expect(convertSection.getByRole("status")).toContainText("1000.00 USD");

  await convertSection.getByLabel("As-of date").fill("2026-01-10");
  await convertSection.getByRole("button", { name: "Convert to USD" }).click();
  await expect(convertSection.getByRole("status")).toContainText("unavailable");

  await selectDropdownOption(page, convertSection, "Currency", "USD — US Dollar");
  await convertSection.getByLabel("Local amount").fill("1234.5");
  await convertSection.getByLabel("As-of date").fill("2026-01-31");
  await convertSection.getByRole("button", { name: "Convert to USD" }).click();
  await expect(convertSection.getByRole("status")).toContainText("1234.50 USD");

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("fx-rates.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});
