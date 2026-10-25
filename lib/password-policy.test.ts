import { describe, expect, it } from "vitest";
import { PASSWORD_RULES, isAcceptablePassword, passwordProblem } from "./password-policy";

const failing = (pw: string) => PASSWORD_RULES.filter((r) => !r.test(pw)).map((r) => r.id);

describe("password policy", () => {
  it("names each unmet rule", () => {
    expect(failing("short1")).toEqual(["length"]);
    expect(failing("onlyletters")).toEqual(["number"]);
    expect(failing("1234567890")).toEqual(["letter"]);
    expect(failing("zażółćgęślą9")).toEqual([]);
  });

  it("flags the byte limit and the email", () => {
    expect(passwordProblem("ż".repeat(36) + "1")).toMatch(/too long/);
    expect(passwordProblem("Anna1@example.com", "anna1@example.com")).toMatch(/email/);
    expect(passwordProblem("correct horse 1", "anna@example.com")).toBeNull();
  });

  it("needs the repeat to match", () => {
    expect(isAcceptablePassword("correct horse 1", "correct horse 1")).toBe(true);
    expect(isAcceptablePassword("correct horse 1", "correct horse 2")).toBe(false);
  });
});
