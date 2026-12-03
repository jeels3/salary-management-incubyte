import { describe, expect, it } from "vitest";
import { meetsPasswordPolicy } from "../../src/auth/services/password-policy.js";

describe("approved HR password policy", () => {
  it("requires eight characters including uppercase, lowercase, a digit and a symbol", () => {
    expect(meetsPasswordPolicy("HrPass1!")).toBe(true);
    expect(meetsPasswordPolicy("HrPas1!")).toBe(false);
    expect(meetsPasswordPolicy("hrpass1!")).toBe(false);
    expect(meetsPasswordPolicy("HRPASS1!")).toBe(false);
    expect(meetsPasswordPolicy("HrPass!!")).toBe(false);
    expect(meetsPasswordPolicy("HrPass12")).toBe(false);
    expect(meetsPasswordPolicy("HrPass1 ")).toBe(false);
  });
});
