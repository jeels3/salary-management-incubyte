import { expect, test, type Page } from "@playwright/test";

async function restoreSession(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-02T00:00:00.000Z"));
  await page.route("**/api/auth/session", (route) => route.fulfill({
    json: { data: {
      account: { id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" },
      expiresAt: "2026-12-02T08:00:00.000Z",
    } },
  }));
}

async function mockPayrollAuxiliaryRoutes(page: Page) {
  await page.route("**/api/unpaid-leave-entries?*", (route) => route.fulfill({
    json: { data: { items: [], total: 0, page: 1, pageSize: 50 } },
  }));
  await page.route("**/api/employees?*", (route) => route.fulfill({
    json: { data: { items: [], pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 } } },
  }));
}

test("payroll shows a safe message when the API returns an invalid success response", async ({ page }) => {
  await restoreSession(page);
  await mockPayrollAuxiliaryRoutes(page);
  await page.route("**/api/payroll?*", (route) => route.fulfill({ json: { data: {} } }));

  await page.goto("/payroll");

  await expect(page.getByRole("alert")).toHaveText("We received an unexpected response. Please try again.");
});

for (const feature of [
  { path: "/fx-rates", endpoint: "**/api/currencies?*" },
  { path: "/analytics", endpoint: "**/api/analytics/salary?*" },
]) {
  test(`${feature.path} shows a safe message for malformed JSON`, async ({ page }) => {
    await restoreSession(page);
    await page.route("**/api/fx-rates", (route) => route.fulfill({ json: { data: [] } }));
    await page.route(feature.endpoint, (route) => route.fulfill({
      contentType: "application/json", body: "{invalid",
    }));

    await page.goto(feature.path);

    await expect(page.getByRole("alert")).toHaveText("We received an unexpected response. Please try again.");
  });
}

test("payroll preserves its network failure message", async ({ page }) => {
  await restoreSession(page);
  await mockPayrollAuxiliaryRoutes(page);
  await page.route("**/api/payroll?*", (route) => route.abort("failed"));

  await page.goto("/payroll");

  await expect(page.getByRole("alert")).toHaveText("Unable to reach the server. Please try again.");
});

test("payroll hides unrecognized server errors", async ({ page }) => {
  await restoreSession(page);
  await mockPayrollAuxiliaryRoutes(page);
  await page.route("**/api/payroll?*", (route) => route.fulfill({
    status: 500, json: { error: { code: "INTERNAL_ERROR", message: "private database detail" } },
  }));

  await page.goto("/payroll");

  await expect(page.getByRole("alert")).toHaveText("Something went wrong. Please try again.");
  await expect(page.getByText("private database detail")).toHaveCount(0);
});

test("a non-JSON unauthorized response expires the session", async ({ page }) => {
  await restoreSession(page);
  await page.route("**/api/payroll?*", (route) => route.fulfill({ status: 401, body: "Unauthorized" }));

  await page.goto("/payroll");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("status")).toHaveText("Your session has expired. Please sign in again.");
});

test("silently refreshes once when concurrent requests receive 401 and retries both", async ({ page }) => {
  await restoreSession(page);
  let refreshed = false;
  let refreshCount = 0;
  let currencyCalls = 0;
  let fxRateCalls = 0;

  await page.route("**/api/auth/refresh", async (route) => {
    refreshCount += 1;
    await new Promise((resolve) => setTimeout(resolve, 40));
    refreshed = true;
    await route.fulfill({
      json: {
        data: {
          account: { id: "11111111-1111-4111-8111-111111111111", email: "hr@example.test" },
          expiresAt: "2026-12-02T08:00:00.000Z",
        },
      },
    });
  });

  await page.route("**/api/currencies?*", (route) => {
    currencyCalls += 1;
    if (!refreshed) {
      return route.fulfill({ status: 401, json: { error: { code: "INVALID_SESSION" } } });
    }
    return route.fulfill({ json: { data: [] } });
  });

  await page.route("**/api/fx-rates", (route) => {
    fxRateCalls += 1;
    if (!refreshed) {
      return route.fulfill({ status: 401, json: { error: { code: "INVALID_SESSION" } } });
    }
    return route.fulfill({ json: { data: [] } });
  });

  await page.goto("/fx-rates");
  await expect(page).toHaveURL(/\/fx-rates$/);
  await expect(page.getByText("No FX rates recorded yet.")).toBeVisible();
  expect(refreshCount).toBe(1);
  expect(currencyCalls).toBe(2);
  expect(fxRateCalls).toBe(2);
});

test("login keeps feature-specific errors and normalized JSON credentials", async ({ page }) => {
  await page.route("**/api/auth/session", (route) => route.fulfill({
    status: 401, json: { error: { code: "INVALID_SESSION" } },
  }));
  await page.route("**/api/auth/login", async (route) => {
    expect(route.request().method()).toBe("POST");
    expect(route.request().headers()["content-type"]).toBe("application/json");
    expect(route.request().postDataJSON()).toEqual({ email: "hr@example.test", password: "Wrong-Password1!" });
    await route.fulfill({
      status: 401, json: { error: { code: "INVALID_CREDENTIALS", message: "private server detail" } },
    });
  });

  await page.goto("/login");
  await page.getByLabel("Email address").fill("HR@EXAMPLE.TEST");
  await page.getByLabel("Password", { exact: true }).fill("Wrong-Password1!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  await expect(page.getByRole("alert")).toHaveText("The email or password is incorrect.");
});

test("logout accepts an empty 204 response", async ({ page }) => {
  await restoreSession(page);
  await mockPayrollAuxiliaryRoutes(page);
  await page.route("**/api/payroll?*", (route) => route.fulfill({
    json: { data: { items: [], total: 0, draftCount: 0, finalizedCount: 0, page: 1, pageSize: 25 } },
  }));
  await page.route("**/api/auth/logout", (route) => route.fulfill({ status: 204 }));

  await page.goto("/payroll");
  await page.getByRole("button", { name: "Sign out" }).click();

  await expect(page).toHaveURL(/\/login$/);
});
