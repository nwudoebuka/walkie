import { describe, expect, it } from "vitest";
import { redactUrl } from "@core/logging";
import { TokenBucket } from "@core/gateway/token-bucket";
import { encodePcm16Wav } from "@modules/transcription";
import { readWavInfo } from "../../src/modules/transcription/domain/wav";
import { canDeleteChannel, channelIdFromName } from "../../src/modules/channels/domain/channel";

describe("channelIdFromName", () => {
  it("turns display names into URL-safe slugs", () => {
    expect(channelIdFromName("  Site B — Crew!! ")).toBe("site-b-crew");
    expect(channelIdFromName("Café Ops")).toBe("cafe-ops");
    expect(channelIdFromName("!!!")).toBe("");
  });
});

describe("canDeleteChannel", () => {
  const channel = { id: "crew", name: "Crew", description: null, createdAt: new Date(0) };

  it("allows only the creator, and never for built-in channels", () => {
    expect(canDeleteChannel({ ...channel, createdBy: { id: "u1", name: "Ada" } }, "u1")).toBe(true);
    expect(canDeleteChannel({ ...channel, createdBy: { id: "u1", name: "Ada" } }, "u2")).toBe(false);
    expect(canDeleteChannel({ ...channel, createdBy: null }, "u1")).toBe(false);
  });
});

describe("WAV", () => {
  it("round-trips PCM16 metadata", () => {
    const wav = encodePcm16Wav(new Uint8Array(16_000), 16_000);
    expect(readWavInfo(wav)).toEqual({ sampleRate: 16_000, channels: 1, bitsPerSample: 16, dataBytes: 16_000, durationMs: 500 });
  });
});

describe("redactUrl", () => {
  it("hides tokens in query strings", () => {
    expect(redactUrl("/v1/ws?token=abc.def&x=1")).toBe("/v1/ws?token=%5Bredacted%5D&x=1");
    expect(redactUrl("/v1/channels")).toBe("/v1/channels");
  });
});

describe("TokenBucket", () => {
  it("allows bursts up to capacity then refills over time", () => {
    let now = 0;
    const bucket = new TokenBucket(2, 1, () => now);
    expect([bucket.tryTake(), bucket.tryTake(), bucket.tryTake()]).toEqual([true, true, false]);
    now = 1_000;
    expect(bucket.tryTake()).toBe(true);
  });
});
