import { upsertTransmission, type Transmission } from "../transmission";

function transmission(id: string, minute: number, overrides: Partial<Transmission> = {}): Transmission {
  return {
    id,
    channelId: "general",
    speaker: { id: "sam", name: "Sam" },
    startedAt: new Date(Date.UTC(2026, 0, 1, 12, minute)),
    durationMs: 1_000,
    status: "transcribing",
    transcript: null,
    failureReason: null,
    ...overrides,
  };
}

describe("upsertTransmission", () => {
  it("adds new transmissions to the top of the first page, newest first", () => {
    const pages = [{ items: [transmission("b", 2), transmission("a", 1)], nextBefore: "cursor" }];
    const result = upsertTransmission(pages, transmission("c", 3));
    expect(result[0]?.items.map((item) => item.id)).toEqual(["c", "b", "a"]);
    expect(result[0]?.nextBefore).toBe("cursor");
  });

  it("replaces an existing transmission in whatever page holds it", () => {
    const pages = [
      { items: [transmission("b", 2)], nextBefore: "x" },
      { items: [transmission("a", 1)], nextBefore: null },
    ];
    const ready = transmission("a", 1, { status: "ready", transcript: "Forklift to gate 4" });
    const result = upsertTransmission(pages, ready);
    expect(result[1]?.items[0]).toBe(ready);
    expect(result[0]).toBe(pages[0]);
  });

  it("creates a first page when there is none", () => {
    expect(upsertTransmission([], transmission("a", 1))).toEqual([{ items: [transmission("a", 1)], nextBefore: null }]);
  });
});
