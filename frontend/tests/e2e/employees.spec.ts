import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

test("manage employees end-to-end: protect, create, duplicate error, search/filter, edit, deactivate and reactivate", async ({ page }, testInfo) => {
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const hrEmail = `hr-emp-${suffix.toLowerCase()}@example.test`;
  const password = "Synthetic-HR-Password1!";
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/employees");
  await expect(page).toHaveURL(/\/login$/);

  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByLabel("Email address").fill(hrEmail);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toHaveText("Your account is ready. Sign in to continue.");

  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/analytics$/);

  await page.getByRole("link", { name: "Employees" }).click();
  await expect(page).toHaveURL(/\/employees$/);
  await expect(page.getByRole("region", { name: "Employee directory" })).toBeVisible();

  const code1 = `EMP-${suffix}-1`;
  const code2 = `EMP-${suffix}-2`;
  const email1 = `anita.${suffix.toLowerCase()}@acme.test`;
  const email2 = `ben.${suffix.toLowerCase()}@acme.test`;
  const directorySection = page.getByRole("region", { name: "Employee directory" });

  await page.getByRole("button", { name: "Add employee" }).click();
  const createDialog = page.getByRole("dialog", { name: "Add employee" });
  await expect(createDialog).toBeVisible();
  await expect(createDialog).toHaveAttribute("aria-modal", "true");
  await page.keyboard.press("Escape");
  await expect(createDialog).toHaveCount(0);

  await page.getByRole("button", { name: "Add employee" }).click();
  await expect(createDialog).toBeVisible();
  await createDialog.getByRole("combobox", { name: "Employment type" }).click();
  await expect(page.getByRole("listbox", { name: "Employment type" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox", { name: "Employment type" })).toHaveCount(0);
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel("Employee ID").fill(code1);
  await createDialog.getByLabel("Email address").fill(email1);
  await createDialog.getByLabel("Full name").fill("Anita Sharma");
  await createDialog.getByLabel("Country").fill("India");
  await createDialog.getByLabel("Department").fill("Engineering");
  await createDialog.getByLabel("Job title").fill("Backend Engineer");
  await selectDropdownOption(page, createDialog, "Employment type", "Full-time");
  await createDialog.getByLabel("Joining date").fill("2026-01-15");
  await createDialog.getByRole("button", { name: "Create employee" }).click();
  await expect(createDialog).toHaveCount(0);

  const row1 = directorySection.getByRole("row", { name: new RegExp(code1) });
  await expect(row1).toBeVisible();

  await page.getByRole("button", { name: "Add employee" }).click();
  await expect(createDialog).toBeVisible();
  await createDialog.getByLabel("Employee ID").fill(code1);
  await createDialog.getByLabel("Email address").fill(`dup-${email1}`);
  await createDialog.getByLabel("Full name").fill("Duplicate Code");
  await createDialog.getByLabel("Country").fill("India");
  await createDialog.getByLabel("Department").fill("Engineering");
  await createDialog.getByLabel("Job title").fill("Engineer");
  await selectDropdownOption(page, createDialog, "Employment type", "Full-time");
  await createDialog.getByLabel("Joining date").fill("2026-02-01");
  await createDialog.getByRole("button", { name: "Create employee" }).click();
  await expect(createDialog.getByRole("alert")).toContainText("employee ID already exists");

  await createDialog.getByLabel("Employee ID").fill(code2);
  await createDialog.getByLabel("Email address").fill(email2);
  await createDialog.getByLabel("Full name").fill("Ben Carter");
  await createDialog.getByLabel("Country").fill("USA");
  await createDialog.getByLabel("Department").fill("Finance");
  await createDialog.getByLabel("Job title").fill("Payroll Analyst");
  await selectDropdownOption(page, createDialog, "Employment type", "Part-time");
  await createDialog.getByLabel("Joining date").fill("2026-02-01");
  await createDialog.getByRole("button", { name: "Create employee" }).click();
  await expect(createDialog).toHaveCount(0);

  const row2 = directorySection.getByRole("row", { name: new RegExp(code2) });
  await expect(row2).toBeVisible();

  const filterSection = page.getByRole("region", { name: "Employee filters" });
  await filterSection.getByLabel("Search by name or ID").fill(code1);
  await filterSection.getByRole("button", { name: "Apply filters" }).click();
  await expect(row1).toBeVisible();
  await expect(row2).toHaveCount(0);

  await row1.getByRole("link", { name: "Anita Sharma" }).click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: "Anita Sharma" })).toBeVisible();

  await page.getByLabel("Job title").fill("Staff Backend Engineer");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText("Employee details updated");
  await expect(page.getByText("Staff Backend Engineer").first()).toBeVisible();

  await page.getByLabel("Last working date").fill("2026-01-10");
  await page.getByRole("button", { name: "Deactivate employee" }).click();
  await expect(page.getByRole("alert")).toContainText("cannot precede");

  await page.getByLabel("Last working date").fill("2026-04-15");
  await page.getByRole("button", { name: "Deactivate employee" }).click();
  await expect(page.getByText("INACTIVE", { exact: true })).toBeVisible();
  await expect(page.getByText("2026-04-15").first()).toBeVisible();

  await page.getByLabel("New joining date").fill("2026-06-01");
  await page.getByRole("button", { name: "Reactivate employee" }).click();
  await expect(page.getByText("ACTIVE", { exact: true })).toBeVisible();
  await expect(page.getByText("2026-06-01").first()).toBeVisible();
  await expect(page.locator("[data-testid='employment-period-row']")).toHaveCount(2);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("employee-detail.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});
