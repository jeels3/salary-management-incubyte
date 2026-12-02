import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";
import { createTestAuthentication } from "../support/authentication.js";

describe("HR authentication API", () => {
  it("returns the same error for unknown email and wrong password without creating sessions (AC-09.2)", async () => {
    const { authentication } = createTestAuthentication();
    const createSession = vi.spyOn(authentication.sessions, "create");
    const app = buildApp({ authentication });
    await app.ready();
    try {
      await request(app.server).post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" }).expect(201);
      const wrongPassword = await request(app.server).post("/auth/login")
        .send({ email: "hr@example.test", password: "incorrect" }).expect(401);
      const unknownEmail = await request(app.server).post("/auth/login")
        .send({ email: "unknown@example.test", password: "HrPass1!" }).expect(401);
      expect(wrongPassword.body).toStrictEqual(unknownEmail.body);
      expect(unknownEmail.body).toStrictEqual({
        error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" },
      });
      expect(createSession).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it.each(["Basic abc", "Bearer invalid", `Bearer ${"x".repeat(43)}`])(
    "rejects invalid authorization without a profile (AC-09.3)", async (authorization) => {
      const { authentication } = createTestAuthentication();
      const app = buildApp({ authentication });
      await app.ready();
      try {
        const response = await request(app.server).get("/auth/me").set("Authorization", authorization);
        expect(response.status).toBe(401);
        expect(response.body).toStrictEqual({
          error: { code: "INVALID_SESSION", message: "A valid session is required" },
        });
      } finally {
        await app.close();
      }
    },
  );

  it("rejects malformed JSON and conceals unexpected persistence errors", async () => {
    const { authentication } = createTestAuthentication();
    const app = buildApp({ authentication });
    await app.ready();
    try {
      await request(app.server).post("/auth/register").type("json").send('{"email":').expect(400);
      vi.spyOn(authentication.registration, "register")
        .mockRejectedValueOnce(new Error("synthetic-sensitive-database-details"));
      const response = await request(app.server).post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" });
      expect(response.status).toBe(500);
      expect(response.body).toStrictEqual({
        error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" },
      });
      expect(response.text).not.toContain("synthetic-sensitive-database-details");
      await request(app.server).get("/health").expect(200, { status: "ok" });
    } finally {
      await app.close();
    }
  });
  it("revokes only the logged-out session (AC-09.4)", async () => {
    const { authentication } = createTestAuthentication();
    const app = buildApp({ authentication });
    await app.ready();
    try {
      const credentials = { email: "hr@example.test", password: "HrPass1!" };
      await request(app.server).post("/auth/register").send(credentials).expect(201);
      const first = await request(app.server).post("/auth/login").send(credentials).expect(200);
      const second = await request(app.server).post("/auth/login").send(credentials).expect(200);
      const firstAuthorization = `Bearer ${first.body.data.token}`;
      const logout = await request(app.server).post("/auth/logout").set("Authorization", firstAuthorization);
      expect(logout.status).toBe(204);
      expect(logout.text).toBe("");
      await request(app.server).get("/auth/me").set("Authorization", firstAuthorization).expect(401);
      await request(app.server).post("/auth/logout").set("Authorization", firstAuthorization).expect(401);
      await request(app.server).get("/auth/me")
        .set("Authorization", `Bearer ${second.body.data.token}`).expect(200);
    } finally {
      await app.close();
    }
  });
  it("allows a valid bearer session and denies it at expiry (AC-09.3, AC-09.5)", async () => {
    const { authentication, setTime } = createTestAuthentication();
    const app = buildApp({ authentication });
    await app.ready();
    try {
      await request(app.server).post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" }).expect(201);
      const login = await request(app.server).post("/auth/login")
        .send({ email: "hr@example.test", password: "HrPass1!" }).expect(200);
      const authorization = `Bearer ${login.body.data.token}`;
      const response = await request(app.server).get("/auth/me").set("Authorization", authorization);
      expect(response.status).toBe(200);
      expect(response.body).toStrictEqual({ data: { id: "hr-user-1", email: "hr@example.test" } });
      const missingRoute = await request(app.server).get("/employees").set("Authorization", authorization);
      expect(missingRoute.status).toBe(404);
      expect(missingRoute.body).toStrictEqual({ error: { code: "NOT_FOUND", message: "Route not found" } });
      setTime("2026-12-02T07:59:59.999Z");
      await request(app.server).get("/auth/me").set("Authorization", authorization).expect(200);
      setTime("2026-12-02T08:00:00Z");
      await request(app.server).get("/auth/me").set("Authorization", authorization).expect(401);
    } finally {
      await app.close();
    }
  });
  it("logs in a registered HR account and returns an eight-hour bearer session (AC-09.1)", async () => {
    const { authentication } = createTestAuthentication();
    const app = buildApp({ authentication });
    await app.ready();
    try {
      await request(app.server).post("/auth/register")
        .send({ email: "hr@example.test", password: "HrPass1!" }).expect(201);
      const response = await request(app.server).post("/auth/login")
        .send({ email: " HR@Example.Test ", password: "HrPass1!" });
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body).toStrictEqual({
        data: {
          account: { id: "hr-user-1", email: "hr@example.test" },
          token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
          expiresAt: "2026-12-02T08:00:00.000Z",
        },
      });
    } finally {
      await app.close();
    }
  });
  it.each([
    { email: "invalid", password: "HrPass1!" },
    { email: "hr@example.test", password: 12345678 },
    { email: "hr@example.test" },
    { email: "hr@example.test", password: "HrPass1!", role: "admin" },
    { email: "hr@example.test", password: "weak" },
  ])("rejects invalid registration input without exposing internals", async (credentials) => {
    const { authentication } = createTestAuthentication();
    const app = buildApp({ authentication });
    await app.ready();
    try {
      const response = await request(app.server).post("/auth/register").send(credentials);
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty("error.code");
      expect(response.body).not.toHaveProperty("stack");
      expect(response.text).not.toContain("passwordHash");
    } finally {
      await app.close();
    }
  });
  it("registers a public HR account without returning password data", async () => {
    const { authentication } = createTestAuthentication();
    const app = buildApp({ authentication });
    await app.ready();
    try {
      const response = await request(app.server).post("/auth/register")
        .send({ email: " HR@Example.Test ", password: "HrPass1!" });
      expect(response.status).toBe(201);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body).toStrictEqual({ data: { id: "hr-user-1", email: "hr@example.test" } });
    } finally {
      await app.close();
    }
  });
  it("denies an employee request without a session (AC-09.3, BR-64)", async () => {
    const app = buildApp();
    await app.ready();
    try {
      const response = await request(app.server).get("/employees");
      expect(response.status).toBe(401);
      expect(response.body).toStrictEqual({
        error: { code: "INVALID_SESSION", message: "A valid session is required" },
      });
    } finally {
      await app.close();
    }
  });
});
