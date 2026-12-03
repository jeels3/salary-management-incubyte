import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { createTestAuthentication } from "../support/authentication.js";
import { createTestFxService } from "../support/fx.js";

describe("Currency and FX rate management API", () => {
  it("protects /fx-rates and manages currencies, FX rates, applicable lookup, and USD conversion (FR-07, AC-07.1..07.6)", async () => {
    const { authentication } = createTestAuthentication();
    const { service: fx } = createTestFxService();
    const app = buildApp({ authentication, fx });
    await app.ready();
    try {
      await request(app.server).get("/fx-rates").expect(401);

      await request(app.server)
        .post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(201);
      const login = await request(app.server)
        .post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" })
        .expect(200);
      const authorization = `Bearer ${login.body.data.token}`;

      const listRes = await request(app.server)
        .get("/fx-rates")
        .set("Authorization", authorization);
      expect(listRes.status).toBe(200);
      expect(listRes.body).toStrictEqual({ data: [] });

      await request(app.server)
        .post("/currencies")
        .set("Authorization", authorization)
        .send({ code: "cad", name: "Canadian Dollar", decimalPrecision: 2 })
        .expect(201);

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", ratePerUsd: "0", effectiveDate: "2026-01-15" })
        .expect(400);

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", ratePerUsd: "-85", effectiveDate: "2026-01-15" })
        .expect(400);

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "USD", ratePerUsd: "1.1", effectiveDate: "2026-01-15" })
        .expect(400);

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", ratePerUsd: "84", effectiveDate: "2026-01-15" })
        .expect(201);
      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", ratePerUsd: "85", effectiveDate: "2026-01-31" })
        .expect(201);
      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", ratePerUsd: "86", effectiveDate: "2026-02-01" })
        .expect(201);

      await request(app.server)
        .post("/fx-rates")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", ratePerUsd: "85.5", effectiveDate: "2026-01-31" })
        .expect(409);

      const applicable = await request(app.server)
        .get("/fx-rates/applicable?currencyCode=INR&asOf=2026-01-31")
        .set("Authorization", authorization)
        .expect(200);
      expect(applicable.body.data.ratePerUsd).toBe("85");
      expect(applicable.body.data.effectiveDate).toBe("2026-01-31");

      const converted = await request(app.server)
        .post("/fx-rates/convert")
        .set("Authorization", authorization)
        .send({ currencyCode: "INR", amount: "85000", asOf: "2026-01-31" })
        .expect(200);
      expect(converted.body.data.conversionAvailable).toBe(true);
      expect(converted.body.data.usdAmount).toBe("1000.00");

      const unavailable = await request(app.server)
        .post("/fx-rates/convert")
        .set("Authorization", authorization)
        .send({ currencyCode: "CAD", amount: "1000", asOf: "2026-01-31" })
        .expect(200);
      expect(unavailable.body.data.conversionAvailable).toBe(false);
      expect(unavailable.body.data.usdAmount).toBeNull();

      const usdConvert = await request(app.server)
        .post("/fx-rates/convert")
        .set("Authorization", authorization)
        .send({ currencyCode: "USD", amount: "1234.5", asOf: "2026-01-31" })
        .expect(200);
      expect(usdConvert.body.data).toMatchObject({
        conversionAvailable: true,
        appliedFxRate: "1",
        usdAmount: "1234.50",
      });
    } finally {
      await app.close();
    }
  });
});
