import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

test("manage monthly payroll end-to-end: protect, validate payday 1-28, prorate mid-month joiner, recalculate draft, and finalize immutably", async ({ page }, testInfo) => {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const hrEmail = `hr-pay-${suffix.toLowerCase()}@example.test`;
  const password = "Synthetic-HR-Password1!";
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/payroll");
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

  const loginRes = await page.request.post("/api/auth/login", {
    data: { email: hrEmail, password },
  });
  expect(loginRes.ok()).toBe(true);
  const { data: apiSession } = (await loginRes.json()) as { data: { token: string } };
  const headers = { Authorization: `Bearer ${apiSession.token}` };

  const compRes = await page.request.get("/api/salary-components?search=BASIC", { headers });
  const compBody = (await compRes.json()) as {
    data: Array<{ id: string; code: string }>;
  };
  let basicComponentId = compBody.data.find((c) => c.code === "BASIC")?.id;
  if (!basicComponentId) {
    const createBasic = await page.request.post("/api/salary-components", {
      headers,
      data: {
        code: "BASIC",
        name: "Basic Salary",
        category: "EARNING",
        calculationType: "FIXED",
        percentageBasis: null,
        defaultValue: "3000.00",
        defaultCurrencyCode: "USD",
        isProratable: true,
      },
    });
    expect(createBasic.ok()).toBe(true);
    basicComponentId = ((await createBasic.json()) as { data: { id: string } }).data.id;
  }

  const empRes = await page.request.post("/api/employees", {
    headers,
    data: {
      employeeCode: `EMP-PAY-${suffix}`,
      email: `pay-${suffix.toLowerCase()}@acme.test`,
      fullName: `Payroll Joiner ${suffix}`,
      country: "United States",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-04-16",
    },
  });
  expect(empRes.ok()).toBe(true);
  const employee = ((await empRes.json()) as { data: { id: string; employeeCode: string } }).data;

  const structRes = await page.request.post(`/api/employees/${employee.id}/salary-structures`, {
    headers,
    data: {
      currencyCode: "USD",
      effectiveFrom: "2026-04-16",
      components: [{ componentId: basicComponentId, value: "3000.00" }],
    },
  });
  expect(structRes.ok()).toBe(true);

  await page.getByRole("link", { name: "Payroll", exact: true }).click();
  await expect(page).toHaveURL(/\/payroll$/);
  await expect(page.getByRole("heading", { name: "Generate payroll" })).toBeVisible();

  const generateSection = page.getByRole("region", { name: "Generate payroll" });
  await generateSection.getByLabel("Year").fill("2026");
  await selectDropdownOption(page, generateSection, "Month", "04 — April");
  await generateSection.getByLabel("Payday (1-28)").fill("29");
  await generateSection.getByRole("button", { name: "Generate payroll" }).click();
  await expect(generateSection.getByRole("alert")).toContainText("between 1 and 28");

  await generateSection.getByLabel("Payday (1-28)").fill("5");
  await generateSection.getByRole("button", { name: "Generate payroll" }).click();
  await expect(generateSection.getByRole("status")).toContainText("2026-05-05");

  const recordsSection = page.getByRole("region", { name: "Payroll records" });
  await recordsSection.getByLabel("Search employee").fill(`EMP-PAY-${suffix}`);
  await recordsSection.getByRole("button", { name: "Apply filters" }).click();
  const empRow = recordsSection.getByRole("row", { name: new RegExp(`EMP-PAY-${suffix}`) });
  await expect(empRow).toBeVisible();
  await expect(empRow).toContainText("15 / 30");
  await expect(empRow).toContainText("1500.00");
  await expect(empRow).toContainText("Draft");

  await empRow.getByRole("button", { name: "Recalculate" }).click();
  await expect(empRow).toContainText("1500.00");

  await empRow.getByRole("link", { name: "View" }).click();
  await expect(page).toHaveURL(/\/payroll\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { name: new RegExp(`Payroll Joiner ${suffix}`) })).toBeVisible();
  await page.getByRole("button", { name: "Finalize record" }).click();
  await expect(page.getByText("Finalized", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Recalculate draft" })).toHaveCount(0);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("payroll.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});

test("record half-day unpaid leave, deduct monthly salary, update draft, and lock on finalization", async ({ page }) => {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const hrEmail = `hr-ul-e2e-${suffix.toLowerCase()}@example.test`;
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

  const loginRes = await page.request.post("/api/auth/login", {
    data: { email: hrEmail, password },
  });
  expect(loginRes.ok()).toBe(true);
  const { data: apiSession } = (await loginRes.json()) as { data: { token: string } };
  const headers = { Authorization: `Bearer ${apiSession.token}` };

  const compRes = await page.request.get("/api/salary-components?search=BASIC", { headers });
  const compBody = (await compRes.json()) as { data: Array<{ id: string; code: string }> };
  let basicComponentId = compBody.data.find((c) => c.code === "BASIC")?.id;
  if (!basicComponentId) {
    const createBasic = await page.request.post("/api/salary-components", {
      headers,
      data: {
        code: "BASIC",
        name: "Basic Salary",
        category: "EARNING",
        calculationType: "FIXED",
        percentageBasis: null,
        defaultValue: "3000.00",
        defaultCurrencyCode: "USD",
        isProratable: true,
      },
    });
    expect(createBasic.ok()).toBe(true);
    basicComponentId = ((await createBasic.json()) as { data: { id: string } }).data.id;
  }

  const empRes = await page.request.post("/api/employees", {
    headers,
    data: {
      employeeCode: `EMP-UL-${suffix}`,
      email: `ul-${suffix.toLowerCase()}@acme.test`,
      fullName: `Leave Employee ${suffix}`,
      country: "United States",
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-04-01",
    },
  });
  expect(empRes.ok()).toBe(true);
  const employee = ((await empRes.json()) as { data: { id: string; employeeCode: string } }).data;

  const structRes = await page.request.post(`/api/employees/${employee.id}/salary-structures`, {
    headers,
    data: {
      currencyCode: "USD",
      effectiveFrom: "2026-04-01",
      components: [{ componentId: basicComponentId, value: "3000.00" }],
    },
  });
  expect(structRes.ok()).toBe(true);

  await page.goto(`/employees/${employee.id}`);
  await expect(page.getByRole("heading", { name: new RegExp(`Leave Employee ${suffix}`) })).toBeVisible();

  await page.getByRole("tab", { name: /^Unpaid leave/ }).click();
  const leaveSection = page.locator(".preview-panel", { hasText: "Unpaid leave dates" });
  await leaveSection.getByLabel("Start date").fill("2026-04-10");
  await selectDropdownOption(page, leaveSection, "Duration", "Full day (1)");
  await leaveSection.getByLabel("Reason").fill("Personal leave");
  await leaveSection.getByRole("button", { name: "Save unpaid leave" }).click();
  await expect(leaveSection.getByRole("status")).toContainText("2026-04-10 (1 day)");

  await leaveSection.getByLabel("Start date").fill("2026-04-15");
  await selectDropdownOption(page, leaveSection, "Duration", "Half day (0.5)");
  await leaveSection.getByLabel("Reason").fill("Doctor visit");
  await leaveSection.getByRole("button", { name: "Save unpaid leave" }).click();
  await expect(leaveSection.getByRole("status")).toContainText("2026-04-15 (0.5 day)");
  await expect(leaveSection).toContainText("2026-04-10");
  await expect(leaveSection).toContainText("2026-04-15");

  await page.getByRole("link", { name: "Payroll", exact: true }).click();
  await expect(page).toHaveURL(/\/payroll$/);

  const generateSection = page.getByRole("region", { name: "Generate payroll" });
  await generateSection.getByLabel("Year").fill("2026");
  await selectDropdownOption(page, generateSection, "Month", "04 — April");
  await generateSection.getByLabel("Payday (1-28)").fill("5");
  await generateSection.getByRole("button", { name: "Generate payroll" }).click();
  await expect(generateSection.getByRole("status")).toContainText("2026-05-05");

  const recordsSection = page.getByRole("region", { name: "Payroll records" });
  await recordsSection.getByLabel("Search employee").fill(`EMP-UL-${suffix}`);
  await recordsSection.getByRole("button", { name: "Apply filters" }).click();

  const empRow = recordsSection.getByRole("row", { name: new RegExp(`EMP-UL-${suffix}`) });
  await expect(empRow).toBeVisible();
  await expect(empRow).toContainText("28.5 / 30");
  await expect(empRow).toContainText("1.5 unpaid (of 30)");
  await expect(empRow).toContainText("2850.00");

  await empRow.getByRole("link", { name: "View" }).click();
  await expect(page).toHaveURL(/\/payroll\/[0-9a-f-]+$/);
  const leaveDatesRegion = page.getByRole("region", { name: "Unpaid leave dates" });
  await expect(leaveDatesRegion).toContainText("2026-04-10");
  await expect(leaveDatesRegion).toContainText("2026-04-15");

  await page.getByLabel("Leave date", { exact: true }).fill("2026-04-20");
  await page.getByLabel("End date (optional)").fill("2026-04-21");
  await page.getByRole("button", { name: "Add leave date" }).click();
  await expect(page.getByRole("status")).toContainText("26.5 paid days");
  await expect(page.getByLabel("Payroll summary")).toContainText("2650.00");

  await leaveDatesRegion
    .getByRole("row", { name: /2026-04-15/ })
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(page.getByRole("status")).toContainText("27 paid days");
  await expect(page.getByLabel("Payroll summary")).toContainText("2700.00");

  await page.getByRole("button", { name: "Finalize record" }).click();
  await expect(page.getByText("Finalized", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Add leave date" })).toHaveCount(0);
  await expect(leaveDatesRegion.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await expect(leaveDatesRegion).toContainText("2026-04-10");
  await expect(leaveDatesRegion).toContainText("2026-04-20");
  await expect(leaveDatesRegion).toContainText("2026-04-21");

  expect(pageErrors).toEqual([]);
});
