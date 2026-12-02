import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { SessionService } from "../../src/auth/services/session.service.js";
import type { SessionRepository } from "../../src/auth/services/session.types.js";

describe("HR sessions", () => {
  it("returns account and expiry for a valid session (AC-09.1, BR-69)", async () => {
    const expiresAt = new Date("2026-12-02T08:00:00Z");
    const findByTokenHash = vi.fn<SessionRepository["findByTokenHash"]>().mockResolvedValueOnce({
      account: { id: "hr-user-1", email: "hr@example.test" },
      expiresAt,
    });
    const service = new SessionService({
      repository: { save: vi.fn(), findByTokenHash, revoke: vi.fn() },
      now: () => new Date("2026-12-02T07:59:59Z"),
      generateToken: () => "unused",
    });

    await expect(service.authenticate("valid-token")).resolves.toStrictEqual({
      account: { id: "hr-user-1", email: "hr@example.test" },
      expiresAt,
    });
  });

  it("rejects a missing session and a session at its exact expiry (AC-09.3, AC-09.5)", async () => {
    const findByTokenHash = vi.fn<SessionRepository["findByTokenHash"]>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        account: { id: "hr-user-1", email: "hr@example.test" },
        expiresAt: new Date("2026-12-02T08:00:00Z"),
      });
    const service = new SessionService({
      repository: { save: vi.fn(), findByTokenHash, revoke: vi.fn() },
      now: () => new Date("2026-12-02T08:00:00Z"),
      generateToken: () => "unused",
    });

    await expect(service.authenticate("unknown-token")).rejects.toMatchObject({ code: "INVALID_SESSION" });
    await expect(service.authenticate("expired-token")).rejects.toMatchObject({ code: "INVALID_SESSION" });
  });
  it("persists only a token hash and expires eight hours after login (AC-09.1, BR-65)", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const service = new SessionService({
      repository: { save, findByTokenHash: vi.fn(), revoke: vi.fn() },
      now: () => new Date("2026-12-02T00:00:00Z"),
      generateToken: () => "synthetic-session-token",
    });

    await expect(service.create("hr-user-1")).resolves.toStrictEqual({
      token: "synthetic-session-token",
      expiresAt: new Date("2026-12-02T08:00:00Z"),
    });
    expect(save).toHaveBeenCalledExactlyOnceWith({
      tokenHash: createHash("sha256").update("synthetic-session-token").digest("hex"),
      userId: "hr-user-1",
      expiresAt: new Date("2026-12-02T08:00:00Z"),
    });
  });
});
