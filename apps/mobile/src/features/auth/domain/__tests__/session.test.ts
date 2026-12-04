import { checkDisplayName, isSessionUsable } from "../session";

describe("checkDisplayName", () => {
  it("trims and collapses whitespace", () => {
    expect(checkDisplayName("  Sam   from  Gate 4 ")).toEqual({ ok: true, name: "Sam from Gate 4" });
  });

  it("rejects empty and long names", () => {
    expect(checkDisplayName("   ").ok).toBe(false);
    expect(checkDisplayName("x".repeat(41)).ok).toBe(false);
  });
});

describe("isSessionUsable", () => {
  const session = { token: "t", expiresAt: new Date("2026-01-01T12:00:00Z"), user: { id: "u", name: "Sam" } };

  it("accepts sessions with time left and rejects ones about to expire", () => {
    expect(isSessionUsable(session, new Date("2026-01-01T11:00:00Z"))).toBe(true);
    expect(isSessionUsable(session, new Date("2026-01-01T11:59:30Z"))).toBe(false);
  });
});
