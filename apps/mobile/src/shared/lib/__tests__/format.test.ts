import { formatClockTime, formatDuration, initials } from "../format";

describe("initials", () => {
  it("uses first and last name", () => {
    expect(initials("Sam Rivera Lopez")).toBe("SL");
  });

  it("uses the first two letters of a single name", () => {
    expect(initials("sam")).toBe("SA");
  });

  it("falls back for blank names", () => {
    expect(initials("   ")).toBe("?");
  });
});

describe("formatDuration", () => {
  it("formats minutes and padded seconds", () => {
    expect(formatDuration(65_400)).toBe("1:05");
    expect(formatDuration(-5)).toBe("0:00");
  });
});

describe("formatClockTime", () => {
  it("pads hours and minutes", () => {
    expect(formatClockTime(new Date(2026, 0, 1, 7, 5))).toBe("07:05");
  });
});
