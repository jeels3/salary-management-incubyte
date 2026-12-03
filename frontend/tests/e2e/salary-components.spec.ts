import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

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
  await expect(page).toHaveURL(/\/analytics$/);

  await page.getByRole("link", { name: "Components", exact: true }).click();
  await expect(page).toHaveURL(/\/salary-components$/);
  await expect(page.getByRole("region", { name: "Salary components directory" })).toBeVisible();

  const hraCode = `HRA_${suffix}`;
  const pfCode = `PF_${suffix}`;
  const matchCode = `MATCH_${suffix}`;

  await page.getByRole("button", { name: "Add component" }).click();
  const formDialog = page.getByRole("dialog", { name: "Add salary component" });
  await expect(formDialog).toBeVisible();
  await expect(formDialog).toHaveAttribute("aria-modal", "true");
  await formDialog.getByLabel("Component code").fill(hraCode);
  await formDialog.getByLabel("Name").fill("Housing Allowance");
  await selectDropdownOption(page, formDialog, "Category", "Earning");
  await selectDropdownOption(page, formDialog, "Calculation type", "Fixed amount");
  await selectDropdownOption(page, formDialog, "Default currency", "USD — US Dollar");
  await formDialog.getByLabel("Default value").fill("1200");
  await formDialog.getByRole("button", { name: "Save component" }).click();
  await expect(formDialog).toHaveCount(0);

  const directorySection = page.getByRole("region", { name: "Salary components directory" });
  const hraRow = directorySection.getByRole("row", { name: new RegExp(hraCode) });
  await expect(hraRow).toBeVisible();
  await expect(hraRow).toContainText("USD");

  await page.getByRole("button", { name: "Add component" }).click();
  await expect(formDialog).toBeVisible();
  await formDialog.getByLabel("Component code").fill(hraCode);
  await formDialog.getByLabel("Name").fill("Duplicate Housing");
  await selectDropdownOption(page, formDialog, "Category", "Earning");
  await selectDropdownOption(page, formDialog, "Calculation type", "Fixed amount");
  await selectDropdownOption(page, formDialog, "Default currency", "USD — US Dollar");
  await formDialog.getByLabel("Default value").fill("900");
  await formDialog.getByRole("button", { name: "Save component" }).click();
  await expect(formDialog.getByRole("alert")).toContainText("already exists");

  await formDialog.getByLabel("Component code").fill(`BAD_${suffix}`);
  await formDialog.getByLabel("Name").fill("Invalid Gross Earning");
  await selectDropdownOption(page, formDialog, "Category", "Earning");
  await selectDropdownOption(page, formDialog, "Calculation type", "Percentage");
  await selectDropdownOption(page, formDialog, "Percentage basis", "Gross");
  await formDialog.getByLabel("Default value").fill("10");
  await formDialog.getByRole("button", { name: "Save component" }).click();
  await expect(formDialog.getByRole("alert")).toContainText("BASIC");

  await formDialog.getByLabel("Component code").fill(pfCode);
  await formDialog.getByLabel("Name").fill("Provident Fund");
  await selectDropdownOption(page, formDialog, "Category", "Deduction");
  await selectDropdownOption(page, formDialog, "Calculation type", "Percentage");
  await selectDropdownOption(page, formDialog, "Percentage basis", "Gross");
  await formDialog.getByLabel("Default value").fill("12");
  await formDialog.getByRole("button", { name: "Save component" }).click();
  await expect(formDialog).toHaveCount(0);

  const pfRow = directorySection.getByRole("row", { name: new RegExp(pfCode) });
  await expect(pfRow).toBeVisible();

  await page.getByRole("button", { name: "Add component" }).click();
  await expect(formDialog).toBeVisible();
  await formDialog.getByLabel("Component code").fill(matchCode);
  await formDialog.getByLabel("Name").fill("Employer Match");
  await selectDropdownOption(page, formDialog, "Category", "Employer contribution");
  await selectDropdownOption(page, formDialog, "Calculation type", "Percentage");
  await selectDropdownOption(page, formDialog, "Percentage basis", "Basic");
  await formDialog.getByLabel("Default value").fill("150");
  await formDialog.getByRole("button", { name: "Save component" }).click();
  await expect(formDialog).toHaveCount(0);

  const matchRow = directorySection.getByRole("row", { name: new RegExp(matchCode) });
  await expect(matchRow).toBeVisible();
  await expect(matchRow).toContainText("150%");

  const filterSection = page.getByRole("region", { name: "Salary component filters" });
  await filterSection.getByLabel("Search by code or name").fill(pfCode);
  await selectDropdownOption(page, filterSection, "Category", "Deduction");
  await filterSection.getByRole("button", { name: "Apply filters" }).click();
  await expect(pfRow).toBeVisible();
  await expect(hraRow).toHaveCount(0);

  await pfRow.getByRole("button", { name: "Edit" }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit salary component" });
  await expect(editDialog).toBeVisible();
  await expect(editDialog).toHaveAttribute("aria-modal", "true");
  await editDialog.getByLabel("Default value").fill("15");
  await editDialog.getByLabel("Active component").uncheck();
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(editDialog).toHaveCount(0);

  await expect(pfRow).toContainText("15%");
  await expect(pfRow).toContainText("INACTIVE");

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("salary-components.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});
