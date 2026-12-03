import { expect, test } from "@playwright/test";

test("an unrelated app render does not reload the employee directory", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-03T00:00:00.000Z"));
  await page.route("**/api/auth/session", (route) => route.fulfill({
    json: { data: {
      account: { id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" },
      expiresAt: "2026-12-03T08:00:00.000Z",
    } },
  }));
  let employeeRequests = 0;
  await page.route("**/api/employees?*", (route) => {
    employeeRequests += 1;
    return route.fulfill({ json: { data: {
      items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    } } });
  });

  await page.goto("/tests/e2e/fixtures/auth-provider.html");
  await expect(page.getByText("0 employees", { exact: true })).toBeVisible();
  expect(employeeRequests).toBe(1);

  await page.getByRole("button", { name: "Refresh shell" }).click();
  await expect(page.getByLabel("Shell refresh count")).toHaveText("1");
  await page.waitForLoadState("networkidle");

  expect(employeeRequests).toBe(1);
  await expect(page.getByRole("region", { name: "Employee directory" })).toBeVisible();
});
