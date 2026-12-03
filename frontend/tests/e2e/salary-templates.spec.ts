import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

test("manage salary templates end-to-end: protect, build bundle, live FR-05 preview, duplicate error, and edit", async ({ page }, testInfo) => {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const hrEmail = `hr-tpl-${suffix.toLowerCase()}@example.test`;
  const password = "Synthetic-HR-Password1!";
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/salary-templates");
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
  const compDir = page.getByRole("region", { name: "Salary components directory" });
  await expect(compDir).toBeVisible();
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
  await selectDropdownOption(page, compForm, "Percentage basis", "Gross");
  await compForm.getByLabel("Default value").fill("10");
  await compForm.getByRole("button", { name: "Save component" }).click();
  await expect(compDir.getByRole("row", { name: new RegExp(pfCode) })).toBeVisible();

  await page.getByRole("link", { name: "Templates", exact: true }).click();
  await expect(page).toHaveURL(/\/salary-templates$/);
  await expect(page.getByRole("region", { name: "Salary templates directory" })).toBeVisible();

  const templateName = `Engineering ${suffix}`;
  await page.getByRole("button", { name: "Add template" }).click();
  const tplDialog = page.getByRole("dialog", { name: "Add salary template" });
  await expect(tplDialog).toBeVisible();
  await expect(tplDialog).toHaveAttribute("aria-modal", "true");
  await tplDialog.getByLabel("Template name").fill(templateName);
  await selectDropdownOption(page, tplDialog, "Currency", "USD — US Dollar");

  await selectDropdownOption(page, tplDialog, "Add component", "BASIC — Basic Salary (Earning)");
  await tplDialog.getByRole("button", { name: "Add to template" }).click();
  await selectDropdownOption(page, tplDialog, "Add component", `${hraCode} — House Rent Allowance (Earning)`);
  await tplDialog.getByRole("button", { name: "Add to template" }).click();
  await selectDropdownOption(page, tplDialog, "Add component", `${pfCode} — Provident Fund (Deduction)`);
  await tplDialog.getByRole("button", { name: "Add to template" }).click();

  await tplDialog.getByLabel("Value for BASIC").fill("4000");
  await tplDialog.getByRole("button", { name: "Preview salary" }).click();

  const previewPanel = tplDialog.getByRole("region", { name: "Salary preview" });
  await expect(previewPanel).toContainText("4800.00");
  await expect(previewPanel).toContainText("480.00");
  await expect(previewPanel).toContainText("4320.00");

  await tplDialog.getByRole("button", { name: "Save template" }).click();
  await expect(tplDialog).toHaveCount(0);
  const tplDirectory = page.getByRole("region", { name: "Salary templates directory" });
  const tplRow = tplDirectory.getByRole("row", { name: new RegExp(templateName) });
  await expect(tplRow).toBeVisible();

  await page.getByRole("button", { name: "Add template" }).click();
  await tplDialog.getByLabel("Template name").fill(templateName.toLowerCase());
  await selectDropdownOption(page, tplDialog, "Add component", "BASIC — Basic Salary (Earning)");
  await tplDialog.getByRole("button", { name: "Add to template" }).click();
  await tplDialog.getByRole("button", { name: "Save template" }).click();
  await expect(tplDialog.getByRole("alert")).toContainText("already exists");
  await tplDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(tplDialog).toHaveCount(0);

  await tplRow.getByRole("button", { name: "Edit" }).click();
  const editDialog = page.getByRole("dialog", { name: "Edit salary template" });
  await expect(editDialog).toBeVisible();
  await expect(editDialog).toHaveAttribute("aria-modal", "true");
  await editDialog.getByLabel(`Value for ${hraCode}`).fill("25");
  await editDialog.getByRole("button", { name: `Remove ${pfCode}` }).click();
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(editDialog).toHaveCount(0);

  await expect(tplRow).toContainText("2 components");

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("salary-templates.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});
