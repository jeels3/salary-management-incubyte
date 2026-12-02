import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("manage salary components end-to-end: protect, create, validate rules, filter, and edit", async ({ page }, testInfo) => {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const hrEmail = `hr-comp-${suffix.toLowerCase()}@example.test`;
  const password = "Synthetic-HR-Password1!";
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/salary-components");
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
  await expect(page).toHaveURL(/\/workspace$/);

  await page.getByRole("link", { name: "Components", exact: true }).click();
  await expect(page).toHaveURL(/\/salary-components$/);
  await expect(page.getByRole("heading", { name: "Salary components" })).toBeVisible();

  const hraCode = `HRA_${suffix}`;
  const pfCode = `PF_${suffix}`;
  const matchCode = `MATCH_${suffix}`;

  await page.getByRole("button", { name: "Add component" }).click();
  const formSection = page.getByRole("region", { name: "Add salary component" });
  await formSection.getByLabel("Component code").fill(hraCode);
  await formSection.getByLabel("Name").fill("Housing Allowance");
  await formSection.getByLabel("Category").selectOption("EARNING");
  await formSection.getByLabel("Calculation type").selectOption("FIXED");
  await formSection.getByLabel("Default currency").selectOption("USD");
  await formSection.getByLabel("Default value").fill("1200");
  await formSection.getByRole("button", { name: "Save component" }).click();

  const directorySection = page.getByRole("region", { name: "Salary components directory" });
  const hraRow = directorySection.getByRole("row", { name: new RegExp(hraCode) });
  await expect(hraRow).toBeVisible();
  await expect(hraRow).toContainText("USD");

  await page.getByRole("button", { name: "Add component" }).click();
  await formSection.getByLabel("Component code").fill(hraCode);
  await formSection.getByLabel("Name").fill("Duplicate Housing");
  await formSection.getByLabel("Category").selectOption("EARNING");
  await formSection.getByLabel("Calculation type").selectOption("FIXED");
  await formSection.getByLabel("Default currency").selectOption("USD");
  await formSection.getByLabel("Default value").fill("900");
  await formSection.getByRole("button", { name: "Save component" }).click();
  await expect(formSection.getByRole("alert")).toContainText("already exists");

  await formSection.getByLabel("Component code").fill(`BAD_${suffix}`);
  await formSection.getByLabel("Name").fill("Invalid Gross Earning");
  await formSection.getByLabel("Category").selectOption("EARNING");
  await formSection.getByLabel("Calculation type").selectOption("PERCENTAGE");
  await formSection.getByLabel("Percentage basis").selectOption("GROSS");
  await formSection.getByLabel("Default value").fill("10");
  await formSection.getByRole("button", { name: "Save component" }).click();
  await expect(formSection.getByRole("alert")).toContainText("BASIC");

  await formSection.getByLabel("Component code").fill(pfCode);
  await formSection.getByLabel("Name").fill("Provident Fund");
  await formSection.getByLabel("Category").selectOption("DEDUCTION");
  await formSection.getByLabel("Calculation type").selectOption("PERCENTAGE");
  await formSection.getByLabel("Percentage basis").selectOption("GROSS");
  await formSection.getByLabel("Default value").fill("12");
  await formSection.getByRole("button", { name: "Save component" }).click();

  const pfRow = directorySection.getByRole("row", { name: new RegExp(pfCode) });
  await expect(pfRow).toBeVisible();

  await page.getByRole("button", { name: "Add component" }).click();
  await formSection.getByLabel("Component code").fill(matchCode);
  await formSection.getByLabel("Name").fill("Employer Match");
  await formSection.getByLabel("Category").selectOption("EMPLOYER_CONTRIBUTION");
  await formSection.getByLabel("Calculation type").selectOption("PERCENTAGE");
  await formSection.getByLabel("Percentage basis").selectOption("BASIC");
  await formSection.getByLabel("Default value").fill("150");
  await formSection.getByRole("button", { name: "Save component" }).click();

  const matchRow = directorySection.getByRole("row", { name: new RegExp(matchCode) });
  await expect(matchRow).toBeVisible();
  await expect(matchRow).toContainText("150%");

  const filterSection = page.getByRole("region", { name: "Salary component filters" });
  await filterSection.getByLabel("Search by code or name").fill(pfCode);
  await filterSection.getByLabel("Category").selectOption("DEDUCTION");
  await filterSection.getByRole("button", { name: "Apply filters" }).click();
  await expect(pfRow).toBeVisible();
  await expect(hraRow).toHaveCount(0);

  await pfRow.getByRole("button", { name: "Edit" }).click();
  const editSection = page.getByRole("region", { name: "Edit salary component" });
  await editSection.getByLabel("Default value").fill("15");
  await editSection.getByLabel("Active component").uncheck();
  await editSection.getByRole("button", { name: "Save changes" }).click();

  await expect(pfRow).toContainText("15%");
  await expect(pfRow).toContainText("INACTIVE");

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("salary-components.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});
