import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

test("assign template with overrides, create first-of-month revision, and query historical salary", async ({ page }, testInfo) => {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const hrEmail = `hr-ss-${suffix.toLowerCase()}@example.test`;
  const password = "Synthetic-HR-Password1!";
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/register");
  await page.getByLabel("Email address").fill(hrEmail);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toHaveText("Your account is ready. Sign in to continue.");

  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/analytics$/);

  await page.getByRole("link", { name: "Components", exact: true }).click();
  const compDir = page.getByRole("region", { name: "Salary components directory" });
  await expect(compDir.getByText(/\d+ components?/)).toBeVisible();

  const basicCodeCell = compDir.locator("td.mono-cell", { hasText: /^BASIC$/ });
  if ((await basicCodeCell.count()) === 0) {
    await page.getByRole("button", { name: "Add component" }).click();
    const compForm = page.getByRole("dialog", { name: "Add salary component" });
    await compForm.getByLabel("Component code").fill("BASIC");
    await compForm.getByLabel("Name").fill("Basic Salary");
    await selectDropdownOption(page, compForm, "Category", "Earning");
    await selectDropdownOption(page, compForm, "Calculation type", "Fixed amount");
    await selectDropdownOption(page, compForm, "Default currency", "USD — US Dollar");
    await compForm.getByLabel("Default value").fill("3000");
    await compForm.getByRole("button", { name: "Save component" }).click();
    await expect(basicCodeCell).toBeVisible();
  }

  const hraCode = `HRA_${suffix}`;
  const pfCode = `PF_${suffix}`;
  await page.getByRole("button", { name: "Add component" }).click();
  const compForm = page.getByRole("dialog", { name: "Add salary component" });
  await compForm.getByLabel("Component code").fill(hraCode);
  await compForm.getByLabel("Name").fill("House Rent Allowance");
  await selectDropdownOption(page, compForm, "Category", "Earning");
  await selectDropdownOption(page, compForm, "Calculation type", "Percentage");
  await selectDropdownOption(page, compForm, "Percentage basis", "Basic");
  await compForm.getByLabel("Default value").fill("20");
  await compForm.getByRole("button", { name: "Save component" }).click();
  await expect(compDir.getByRole("row", { name: new RegExp(hraCode) })).toBeVisible();

  await page.getByRole("button", { name: "Add component" }).click();
  await compForm.getByLabel("Component code").fill(pfCode);
  await compForm.getByLabel("Name").fill("Provident Fund");
  await selectDropdownOption(page, compForm, "Category", "Deduction");
  await selectDropdownOption(page, compForm, "Calculation type", "Percentage");
  await selectDropdownOption(page, compForm, "Percentage basis", "Basic");
  await compForm.getByLabel("Default value").fill("10");
  await compForm.getByRole("button", { name: "Save component" }).click();
  await expect(compDir.getByRole("row", { name: new RegExp(pfCode) })).toBeVisible();

  const templateName = `US Core ${suffix}`;
  await page.getByRole("link", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "Add template" }).click();
  const tplForm = page.getByRole("dialog", { name: "Add salary template" });
  await tplForm.getByLabel("Template name").fill(templateName);
  await selectDropdownOption(page, tplForm, "Currency", "USD — US Dollar");
  await selectDropdownOption(page, tplForm, "Add component", "BASIC — Basic Salary (Earning)");
  await tplForm.getByRole("button", { name: "Add to template" }).click();
  await selectDropdownOption(page, tplForm, "Add component", `${hraCode} — House Rent Allowance (Earning)`);
  await tplForm.getByRole("button", { name: "Add to template" }).click();
  await selectDropdownOption(page, tplForm, "Add component", `${pfCode} — Provident Fund (Deduction)`);
  await tplForm.getByRole("button", { name: "Add to template" }).click();
  await tplForm.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByRole("row", { name: new RegExp(templateName) })).toBeVisible();

  const empCode = `EMP-SS-${suffix}`;
  await page.getByRole("link", { name: "Employees", exact: true }).click();
  await page.getByRole("button", { name: "Add employee" }).click();
  const empForm = page.getByRole("dialog", { name: "Add employee" });
  await empForm.getByLabel("Employee ID").fill(empCode);
  await empForm.getByLabel("Email address").fill(`ss-${suffix.toLowerCase()}@acme.test`);
  await empForm.getByLabel("Full name").fill("Priya Nair");
  await empForm.getByLabel("Country").fill("USA");
  await empForm.getByLabel("Department").fill("Engineering");
  await empForm.getByLabel("Job title").fill("Senior Engineer");
  await selectDropdownOption(page, empForm, "Employment type", "Full-time");
  await empForm.getByLabel("Joining date").fill("2026-01-15");
  await empForm.getByRole("button", { name: "Create employee" }).click();

  const empRow = page.getByRole("row", { name: new RegExp(empCode) });
  await expect(empRow).toBeVisible();
  await empRow.getByRole("link", { name: "Priya Nair" }).click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]+$/);

  const salarySection = page.getByRole("region", { name: "Salary and revisions" });
  await expect(salarySection).toBeVisible();
  await salarySection.getByRole("button", { name: "Assign salary" }).click();

  const assignDialog = page.getByRole("dialog", { name: "Assign salary" });
  await expect(assignDialog).toBeVisible();
  await expect(assignDialog).toHaveAttribute("aria-modal", "true");
  await selectDropdownOption(page, assignDialog, "Source template", `${templateName} (USD)`);
  await assignDialog.getByLabel(`Value for ${hraCode}`).fill("25");
  await assignDialog.getByRole("button", { name: `Remove ${pfCode}` }).click();
  await assignDialog.getByRole("button", { name: "Preview salary" }).click();
  await expect(assignDialog.getByRole("region", { name: "Salary preview" })).toContainText("3750.00");

  await assignDialog.getByRole("button", { name: "Save salary structure" }).click();
  await expect(assignDialog).toHaveCount(0);
  await expect(salarySection.locator("[data-testid='salary-structure-row']")).toHaveCount(1);
  await expect(salarySection.locator("[data-testid='salary-structure-row']").first()).toContainText("3750.00");

  await salarySection.getByRole("button", { name: "New revision" }).click();
  const revisionDialog = page.getByRole("dialog", { name: "New salary revision" });
  await expect(revisionDialog).toBeVisible();
  await revisionDialog.getByLabel("Effective date").fill("2026-04-11");
  await revisionDialog.getByLabel("Value for BASIC").fill("4000");
  await revisionDialog.getByRole("button", { name: "Save salary structure" }).click();
  await expect(revisionDialog.getByRole("alert")).toContainText("first day");

  await revisionDialog.getByLabel("Effective date").fill("2026-05-01");
  await revisionDialog.getByRole("button", { name: "Save salary structure" }).click();
  await expect(revisionDialog).toHaveCount(0);
  await expect(salarySection.locator("[data-testid='salary-structure-row']")).toHaveCount(2);

  const mayRow = salarySection.locator("[data-testid='salary-structure-row']", { hasText: "2026-05-01" }).first();
  await mayRow.getByRole("button", { name: "Edit" }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit salary structure" });
  await expect(editDialog).toBeVisible();
  await expect(editDialog.getByLabel("Effective date")).toBeDisabled();
  await editDialog.getByLabel("Value for BASIC").fill("4500");
  await editDialog.getByRole("button", { name: "Preview salary" }).click();
  await expect(editDialog.getByRole("region", { name: "Salary preview" })).toContainText("5625.00");
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(editDialog).toHaveCount(0);

  await expect(salarySection.locator("[data-testid='salary-structure-row']")).toHaveCount(3);
  const activeMayRow = salarySection
    .locator("[data-testid='salary-structure-row']", { hasText: "5625.00" })
    .first();
  await expect(activeMayRow).toContainText("ACTIVE");
  await activeMayRow.getByRole("button", { name: /2026-05-01/ }).click();
  const detailDialog = page.getByRole("dialog", { name: /Salary structure/ });
  await expect(detailDialog).toBeVisible();
  await expect(detailDialog).toContainText("4500.00");
  await expect(detailDialog).toContainText("1125.00");
  await detailDialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(detailDialog).toHaveCount(0);

  await salarySection.getByLabel("As-of date").fill("2026-05-15");
  await salarySection.getByRole("button", { name: "Lookup" }).click();
  await expect(salarySection.getByRole("region", { name: "Applicable salary" })).toContainText("5625.00");

  await salarySection.getByLabel("As-of date").fill("2026-04-15");
  await salarySection.getByRole("button", { name: "Lookup" }).click();
  await expect(salarySection.getByRole("region", { name: "Applicable salary" })).toContainText("3750.00");

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("salary-structures.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});
