import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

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
  await expect(page).toHaveURL(/\/workspace$/);

  await page.getByRole("link", { name: "Components", exact: true }).click();
  const compDir = page.getByRole("region", { name: "Salary components directory" });
  await expect(compDir.getByText(/\d+ components?/)).toBeVisible();

  const basicCodeCell = compDir.locator("td.mono-cell", { hasText: /^BASIC$/ });
  if ((await basicCodeCell.count()) === 0) {
    await page.getByRole("button", { name: "Add component" }).click();
    const compForm = page.getByRole("region", { name: "Add salary component" });
    await compForm.getByLabel("Component code").fill("BASIC");
    await compForm.getByLabel("Name").fill("Basic Salary");
    await compForm.getByLabel("Category").selectOption("EARNING");
    await compForm.getByLabel("Calculation type").selectOption("FIXED");
    await compForm.getByLabel("Default currency").selectOption("USD");
    await compForm.getByLabel("Default value").fill("3000");
    await compForm.getByRole("button", { name: "Save component" }).click();
    await expect(basicCodeCell).toBeVisible();
  }

  const hraCode = `HRA_${suffix}`;
  const pfCode = `PF_${suffix}`;
  await page.getByRole("button", { name: "Add component" }).click();
  const compForm = page.getByRole("region", { name: "Add salary component" });
  await compForm.getByLabel("Component code").fill(hraCode);
  await compForm.getByLabel("Name").fill("House Rent Allowance");
  await compForm.getByLabel("Category").selectOption("EARNING");
  await compForm.getByLabel("Calculation type").selectOption("PERCENTAGE");
  await compForm.getByLabel("Percentage basis").selectOption("BASIC");
  await compForm.getByLabel("Default value").fill("20");
  await compForm.getByRole("button", { name: "Save component" }).click();
  await expect(compDir.getByRole("row", { name: new RegExp(hraCode) })).toBeVisible();

  await page.getByRole("button", { name: "Add component" }).click();
  await compForm.getByLabel("Component code").fill(pfCode);
  await compForm.getByLabel("Name").fill("Provident Fund");
  await compForm.getByLabel("Category").selectOption("DEDUCTION");
  await compForm.getByLabel("Calculation type").selectOption("PERCENTAGE");
  await compForm.getByLabel("Percentage basis").selectOption("BASIC");
  await compForm.getByLabel("Default value").fill("10");
  await compForm.getByRole("button", { name: "Save component" }).click();
  await expect(compDir.getByRole("row", { name: new RegExp(pfCode) })).toBeVisible();

  const templateName = `US Core ${suffix}`;
  await page.getByRole("link", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "Add template" }).click();
  const tplForm = page.getByRole("region", { name: "Add salary template" });
  await tplForm.getByLabel("Template name").fill(templateName);
  await tplForm.getByLabel("Currency").selectOption("USD");
  await tplForm.getByLabel("Add component").selectOption({ label: "BASIC — Basic Salary (Earning)" });
  await tplForm.getByRole("button", { name: "Add to template" }).click();
  await tplForm.getByLabel("Add component").selectOption({ label: `${hraCode} — House Rent Allowance (Earning)` });
  await tplForm.getByRole("button", { name: "Add to template" }).click();
  await tplForm.getByLabel("Add component").selectOption({ label: `${pfCode} — Provident Fund (Deduction)` });
  await tplForm.getByRole("button", { name: "Add to template" }).click();
  await tplForm.getByRole("button", { name: "Save template" }).click();
  await expect(page.getByRole("row", { name: new RegExp(templateName) })).toBeVisible();

  const empCode = `EMP-SS-${suffix}`;
  await page.getByRole("link", { name: "Employees", exact: true }).click();
  await page.getByRole("button", { name: "Add employee" }).click();
  const empForm = page.getByRole("region", { name: "Add employee" });
  await empForm.getByLabel("Employee ID").fill(empCode);
  await empForm.getByLabel("Email address").fill(`ss-${suffix.toLowerCase()}@acme.test`);
  await empForm.getByLabel("Full name").fill("Priya Nair");
  await empForm.getByLabel("Country").fill("USA");
  await empForm.getByLabel("Department").fill("Engineering");
  await empForm.getByLabel("Job title").fill("Senior Engineer");
  await empForm.getByLabel("Employment type").selectOption("FULL_TIME");
  await empForm.getByLabel("Joining date").fill("2026-01-15");
  await empForm.getByRole("button", { name: "Create employee" }).click();

  const empRow = page.getByRole("row", { name: new RegExp(empCode) });
  await expect(empRow).toBeVisible();
  await empRow.getByRole("link", { name: "Priya Nair" }).click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]+$/);

  const salarySection = page.getByRole("region", { name: "Salary and revisions" });
  await expect(salarySection).toBeVisible();
  await salarySection.getByRole("button", { name: "Assign salary" }).click();

  await salarySection.getByLabel("Source template").selectOption({ label: `${templateName} (USD)` });
  await salarySection.getByLabel(`Value for ${hraCode}`).fill("25");
  await salarySection.getByRole("button", { name: `Remove ${pfCode}` }).click();
  await salarySection.getByRole("button", { name: "Preview salary" }).click();
  await expect(salarySection.getByRole("region", { name: "Salary preview" })).toContainText("3750.00");

  await salarySection.getByRole("button", { name: "Save salary structure" }).click();
  await expect(salarySection.locator("[data-testid='salary-structure-row']")).toHaveCount(1);
  await expect(salarySection.locator("[data-testid='salary-structure-row']").first()).toContainText("3750.00");

  await salarySection.getByRole("button", { name: "New revision" }).click();
  await salarySection.getByLabel("Effective date").fill("2026-04-11");
  await salarySection.getByLabel("Value for BASIC").fill("4000");
  await salarySection.getByRole("button", { name: "Save salary structure" }).click();
  await expect(salarySection.getByRole("alert")).toContainText("first day");

  await salarySection.getByLabel("Effective date").fill("2026-05-01");
  await salarySection.getByRole("button", { name: "Save salary structure" }).click();
  await expect(salarySection.locator("[data-testid='salary-structure-row']")).toHaveCount(2);

  const mayRow = salarySection.locator("[data-testid='salary-structure-row']", { hasText: "2026-05-01" }).first();
  await mayRow.getByRole("button", { name: "Edit" }).click();
  await expect(salarySection.getByLabel("Effective date")).toBeDisabled();
  await salarySection.getByLabel("Value for BASIC").fill("4500");
  await salarySection.getByRole("button", { name: "Preview salary" }).click();
  await expect(salarySection.getByRole("region", { name: "Salary preview" })).toContainText("5625.00");
  await salarySection.getByRole("button", { name: "Save changes" }).click();

  await expect(salarySection.locator("[data-testid='salary-structure-row']")).toHaveCount(3);
  await expect(
    salarySection.locator("[data-testid='salary-structure-row']", { hasText: "5625.00" }).first(),
  ).toContainText("ACTIVE");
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
