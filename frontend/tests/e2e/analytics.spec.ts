import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { selectDropdownOption } from "./support/select";

test("view salary analytics end-to-end: protect, normalize mixed currencies to USD, switch metrics, filter, and handle empty state", async ({ page }, testInfo) => {
  const suffix = randomUUID().slice(0, 6).toUpperCase();
  const hrEmail = `hr-an-${suffix.toLowerCase()}@example.test`;
  const password = "Synthetic-HR-Password1!";
  const uniqueCountry = `AnalyticCountry_${suffix}`;
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/analytics");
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

  const loginRes = await page.request.post("/api/auth/login", { data: { email: hrEmail, password } });
  expect(loginRes.ok()).toBe(true);
  const { data: apiSession } = (await loginRes.json()) as { data: { token: string } };
  const headers = { Authorization: `Bearer ${apiSession.token}` };

  const inrRateCheck = await page.request.get("/api/fx-rates/applicable?currencyCode=INR&asOf=2026-01-31", {
    headers,
  });
  const inrRateBody = (await inrRateCheck.json()) as { data: { ratePerUsd: string } | null };
  if (!inrRateBody.data) {
    await page.request.post("/api/fx-rates", {
      headers,
      data: { currencyCode: "INR", ratePerUsd: "85", effectiveDate: "2026-01-01" },
    });
  }
  const latestInrRateRes = await page.request.get("/api/fx-rates/applicable?currencyCode=INR&asOf=2026-01-31", {
    headers,
  });
  const ratePerUsd = Number(((await latestInrRateRes.json()) as { data: { ratePerUsd: string } }).data.ratePerUsd);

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
    basicComponentId = ((await createBasic.json()) as { data: { id: string } }).data.id;
  }

  const emp1Res = await page.request.post("/api/employees", {
    headers,
    data: {
      employeeCode: `EMP-AN1-${suffix}`,
      email: `an1-${suffix.toLowerCase()}@acme.test`,
      fullName: `Analytics India ${suffix}`,
      country: uniqueCountry,
      department: "Engineering",
      jobTitle: "Engineer",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-01",
    },
  });
  expect(emp1Res.ok()).toBe(true);
  const emp1 = ((await emp1Res.json()) as { data: { id: string } }).data;

  const emp2Res = await page.request.post("/api/employees", {
    headers,
    data: {
      employeeCode: `EMP-AN2-${suffix}`,
      email: `an2-${suffix.toLowerCase()}@acme.test`,
      fullName: `Analytics US ${suffix}`,
      country: uniqueCountry,
      department: "Finance",
      jobTitle: "Analyst",
      employmentType: "FULL_TIME",
      joiningDate: "2026-01-01",
    },
  });
  expect(emp2Res.ok()).toBe(true);
  const emp2 = ((await emp2Res.json()) as { data: { id: string } }).data;

  const inrLocalBasic = (1000 * ratePerUsd).toFixed(2);
  await page.request.post(`/api/employees/${emp1.id}/salary-structures`, {
    headers,
    data: {
      currencyCode: "INR",
      effectiveFrom: "2026-01-01",
      components: [{ componentId: basicComponentId, value: inrLocalBasic }],
    },
  });
  await page.request.post(`/api/employees/${emp2.id}/salary-structures`, {
    headers,
    data: {
      currencyCode: "USD",
      effectiveFrom: "2026-01-01",
      components: [{ componentId: basicComponentId, value: "3000.00" }],
    },
  });

  const genRes = await page.request.post("/api/payroll/generate", {
    headers,
    data: { periodYear: 2026, periodMonth: 1, paydayDay: 5, employeeIds: [emp1.id, emp2.id] },
  });
  expect(genRes.ok()).toBe(true);
  const runId = ((await genRes.json()) as { data: { id: string } }).data.id;
  await expect.poll(async () => {
    const runRes = await page.request.get(`/api/payroll/runs/${runId}`, { headers });
    return ((await runRes.json()) as { data: { status: string } }).data.status;
  }).toBe("COMPLETED");
  await page.request.post("/api/payroll/finalize", {
    headers,
    data: { periodYear: 2026, periodMonth: 1, employeeIds: [emp1.id, emp2.id] },
  });

  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page).toHaveURL(/\/analytics$/);
  await expect(page.getByRole("heading", { name: "Analytics filters" })).toBeVisible();

  const filterSection = page.getByRole("region", { name: "Analytics filters" });
  await selectDropdownOption(page, filterSection, "Country", uniqueCountry);
  await filterSection.getByRole("button", { name: "Apply filters" }).click();

  const summarySection = page.getByRole("region", { name: "Compensation summary" });
  await expect(summarySection).toContainText("4000.00 USD");
  await expect(summarySection).toContainText("2000.00 USD");

  await selectDropdownOption(page, filterSection, "Reporting metric", "Net");
  await filterSection.getByRole("button", { name: "Apply filters" }).click();
  await expect(summarySection).toContainText("4000.00 USD");

  await filterSection.getByLabel("Minimum USD").fill("999999");
  await filterSection.getByRole("button", { name: "Apply filters" }).click();
  await expect(summarySection).toContainText("0.00 USD");
  await expect(summarySection).toContainText("N/A");

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("analytics.png"), fullPage: true });
  expect(pageErrors).toEqual([]);
});
