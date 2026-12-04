import { backoffDelay } from "../backoff";

const options = { baseMs: 500, maxMs: 15_000 };

describe("backoffDelay", () => {
  it("grows exponentially up to the cap", () => {
    const top = () => 1;
    expect([0, 1, 2, 3, 10].map((attempt) => backoffDelay(attempt, options, top))).toEqual([
      500, 1000, 2000, 4000, 15_000,
    ]);
  });

  it("applies full jitter", () => {
    expect(backoffDelay(2, options, () => 0.5)).toBe(1000);
    expect(backoffDelay(2, options, () => 0)).toBe(0);
  });
});
