import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

test("generate monthly salary slip in UI only when paid (finalized) and download PDF", async ({ page }) => {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const hrEmail = `hr-slip-e2e-${suffix.toLowerCase()}@example.test`;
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
        defaultValue: "4000.00",
        defaultCurrencyCode: "USD",
        isProratable: true,
      },
    });
    expect(createBasic.ok()).toBe(true);
    basicComponentId = ((await createBasic.json()) as { data: { id: string } }).data.id;
  }

  const pfCreate = await page.request.post("/api/salary-components", {
    headers,
    data: {
      code: `PF_${suffix}`,
      name: "Provident Fund",
      category: "DEDUCTION",
      calculationType: "PERCENTAGE",
      percentageBasis: "BASIC",
      defaultValue: "10",
      defaultCurrencyCode: null,
      isProratable: true,
    },
  });
  expect(pfCreate.ok()).toBe(true);
  const pfComponentId = ((await pfCreate.json()) as { data: { id: string } }).data.id;

  const empRes = await page.request.post("/api/employees", {
    headers,
    data: {
      employeeCode: `EMP-SLIP-${suffix}`,
      email: `slip-${suffix.toLowerCase()}@acme.test`,
      fullName: `Slip Employee ${suffix}`,
      country: "United States",
      department: "Engineering",
      jobTitle: "Senior Engineer",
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
      components: [
        { componentId: basicComponentId, value: "4000.00" },
        { componentId: pfComponentId, value: "10" },
      ],
    },
  });
  expect(structRes.ok()).toBe(true);

  await page.goto(`/employees/${employee.id}`);
  await expect(page.getByRole("heading", { name: new RegExp(`Slip Employee ${suffix}`) })).toBeVisible();

  await page.getByRole("tab", { name: "Salary slip" }).click();
  const slipPanel = page.getByRole("region", { name: "Monthly salary slip" });
  await slipPanel.getByLabel("Year").fill("2026");
  await selectDropdownOption(page, slipPanel, "Month", "04 — April");
  await slipPanel.getByRole("button", { name: "Generate salary slip" }).click();
  await expect(slipPanel.getByRole("alert")).toContainText("not paid");

  const genRes = await page.request.post("/api/payroll/generate", {
    headers,
    data: {
      periodYear: 2026,
      periodMonth: 4,
      paydayDay: 5,
      employeeIds: [employee.id],
    },
  });
  expect(genRes.ok()).toBe(true);
  const runId = ((await genRes.json()) as { data: { id: string } }).data.id;
  await expect.poll(async () => {
    const runRes = await page.request.get(`/api/payroll/runs/${runId}`, { headers });
    return ((await runRes.json()) as { data: { status: string } }).data.status;
  }).toBe("COMPLETED");
  const listRes = await page.request.get(`/api/payroll?periodYear=2026&periodMonth=4&employeeId=${employee.id}`, {
    headers,
  });
  expect(listRes.ok()).toBe(true);
  const payrollRecordId = ((await listRes.json()) as { data: { items: Array<{ id: string }> } }).data.items[0]!.id;

  await slipPanel.getByRole("button", { name: "Generate salary slip" }).click();
  await expect(slipPanel.getByRole("alert")).toContainText("draft");

  const finRes = await page.request.post(`/api/payroll/${payrollRecordId}/finalize`, { headers });
  expect(finRes.ok()).toBe(true);

  await slipPanel.getByRole("button", { name: "Generate salary slip" }).click();
  const slipSheet = slipPanel.getByTestId("salary-slip-sheet");
  await expect(slipSheet).toBeVisible();
  await expect(slipSheet).toContainText(`Slip Employee ${suffix}`);
  await expect(slipSheet).toContainText(`EMP-SLIP-${suffix}`);
  await expect(slipSheet).toContainText("2026-04");
  await expect(slipSheet).toContainText("Basic Salary");
  await expect(slipSheet).toContainText("Provident Fund");
  await expect(slipSheet).toContainText("USD 3600.00");

  const downloadPromise = page.waitForEvent("download");
  await slipPanel.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(`salary-slip-EMP-SLIP-${suffix}-2026-04.pdf`);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const pdfBytes = await readFile(downloadPath!);
  expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");

  await page.goto(`/payroll/${payrollRecordId}`);
  await page.getByRole("link", { name: "View salary slip" }).click();
  await expect(page).toHaveURL(new RegExp(`/payroll/${payrollRecordId}/salary-slip$`));
  await expect(page.getByTestId("salary-slip-sheet")).toContainText("USD 3600.00");

  const detailDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const detailDownload = await detailDownloadPromise;
  expect(detailDownload.suggestedFilename()).toBe(`salary-slip-EMP-SLIP-${suffix}-2026-04.pdf`);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(pageErrors).toEqual([]);
});
