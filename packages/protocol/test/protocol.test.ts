import { describe, expect, it } from "vitest";
import {
  AudioCodec,
  AUDIO_FRAME_HEADER_BYTES,
  clientMessage,
  decodeAudioFrame,
  encodeAudioFrame,
  serverMessage,
} from "../src";

describe("clientMessage", () => {
  it("accepts a valid floor request", () => {
    expect(clientMessage.safeParse({ type: "floor.request", channelId: "general" }).success).toBe(true);
  });

  it("rejects unknown types and bad channel ids", () => {
    expect(clientMessage.safeParse({ type: "floor.steal", channelId: "general" }).success).toBe(false);
    expect(clientMessage.safeParse({ type: "join", channelId: "Not A Slug" }).success).toBe(false);
    expect(clientMessage.safeParse({ type: "join" }).success).toBe(false);
  });
});

describe("serverMessage", () => {
  it("accepts a floor.released broadcast", () => {
    const result = serverMessage.safeParse({
      type: "floor.released",
      channelId: "general",
      speaker: { id: "u1", name: "Sam" },
      transmissionId: "t1",
      reason: "expired",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an unknown release reason", () => {
    const result = serverMessage.safeParse({
      type: "floor.released",
      channelId: "general",
      speaker: { id: "u1", name: "Sam" },
      transmissionId: "t1",
      reason: "bored",
    });
    expect(result.success).toBe(false);
  });
});

describe("audio frames", () => {
  const payload = new Uint8Array([1, 2, 3, 4]);

  it("round-trips header and payload", () => {
    const bytes = encodeAudioFrame(
      { codec: AudioCodec.pcm16, sampleRate: 16_000, sequence: 7, timestampMs: 140 },
      payload,
    );
    expect(bytes.byteLength).toBe(AUDIO_FRAME_HEADER_BYTES + payload.byteLength);
    const result = decodeAudioFrame(bytes);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.frame.header).toEqual({
        version: 1,
        codec: AudioCodec.pcm16,
        sampleRate: 16_000,
        sequence: 7,
        timestampMs: 140,
      });
      expect([...result.frame.payload]).toEqual([1, 2, 3, 4]);
    }
  });

  it("rejects truncated, odd-length and unsupported frames", () => {
    expect(decodeAudioFrame(new Uint8Array(5)).ok).toBe(false);
    const odd = encodeAudioFrame(
      { codec: AudioCodec.pcm16, sampleRate: 16_000, sequence: 0, timestampMs: 0 },
      new Uint8Array(3),
    );
    expect(decodeAudioFrame(odd).ok).toBe(false);
    const badRate = encodeAudioFrame(
      { codec: AudioCodec.pcm16, sampleRate: 11_025, sequence: 0, timestampMs: 0 },
      payload,
    );
    expect(decodeAudioFrame(badRate).ok).toBe(false);
  });
});
