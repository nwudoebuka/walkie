import { canDeleteChannel, checkChannelId, checkChannelName, sortChannels, type Channel } from "../channel";

const channel = (id: string, onlineCount: number, speaking = false): Channel => ({
  id,
  name: id,
  description: null,
  onlineCount,
  speaker: speaking ? { id: "s", name: "Sam" } : null,
  createdById: null,
});

describe("channels", () => {
  it("puts live channels first, then busier ones, then by name", () => {
    const sorted = sortChannels([channel("b", 1), channel("a", 1), channel("c", 5), channel("d", 0, true)]);
    expect(sorted.map((item) => item.id)).toEqual(["d", "c", "a", "b"]);
  });

  it("validates channel names", () => {
    expect(checkChannelName("  Site   B ")).toEqual({ ok: true, name: "Site B" });
    expect(checkChannelName("a").ok).toBe(false);
    expect(checkChannelName("!!!").ok).toBe(false);
  });

  it("validates channel ids from deep links", () => {
    expect(checkChannelId("site-b-crew")).toBe(true);
    expect(checkChannelId("../etc")).toBe(false);
    expect(checkChannelId("Ops")).toBe(false);
  });
});

describe("canDeleteChannel", () => {
  it("allows only the creator, and never for built-in channels", () => {
    expect(canDeleteChannel({ ...channel("crew", 0), createdById: "u1" }, "u1")).toBe(true);
    expect(canDeleteChannel({ ...channel("crew", 0), createdById: "u1" }, "u2")).toBe(false);
    expect(canDeleteChannel(channel("general", 0), "u1")).toBe(false);
  });
});
