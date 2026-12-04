import { describe, expect, it, vi } from "vitest";
import { encodePcm16Wav, TranscriptionService, type SpeechToText, type Transmission } from "@modules/transcription";
import { InMemoryTransmissions } from "../support/in-memory-adapters";

const pcm = (ms: number, sampleRate = 16_000) => new Uint8Array(Math.round((sampleRate * 2 * ms) / 1000));
const speaker = { id: "u1", name: "Alice" };
const wav = (ms = 500) => encodePcm16Wav(pcm(ms), 16_000);

function setup(speechToText: SpeechToText, limits: { maxConcurrent?: number; maxWaiting?: number } = {}) {
  const repository = new InMemoryTransmissions();
  const events: { kind: string; transmission: Transmission }[] = [];
  const errors: unknown[] = [];
  const record = (kind: string) => (transmission: Transmission) => {
    events.push({ kind, transmission });
    return Promise.resolve();
  };
  const service = new TranscriptionService(
    repository,
    speechToText,
    { created: record("created"), ready: record("ready"), failed: record("failed") },
    { minClipMs: 200, maxClipMs: 60_000, maxConcurrent: limits.maxConcurrent ?? 4, maxWaiting: limits.maxWaiting ?? 10 },
    (error) => errors.push(error),
  );
  return { service, repository, events, errors };
}

describe("TranscriptionService", () => {
  it("transcribes a live clip from memory and publishes created then ready", async () => {
    const transcribe = vi.fn().mockResolvedValue({ text: "  Delivery at gate 4  " });
    const { service, events } = setup({ transcribe });
    const startedAt = new Date("2026-12-02T10:00:00Z");
    await service.ingestLiveClip({
      transmissionId: "t1",
      channelId: "general",
      speaker,
      startedAt,
      endedAt: new Date(startedAt.getTime() + 1_000),
      sampleRate: 16_000,
      pcm: pcm(1_000),
    });
    await service.drain();
    expect(transcribe.mock.calls[0]?.[0].audio.byteLength).toBe(44 + 32_000);
    expect(events.map((event) => event.kind)).toEqual(["created", "ready"]);
    expect(events[1]?.transmission).toMatchObject({ id: "t1", status: "ready", transcript: "Delivery at gate 4" });
  });

  it("returns before transcription finishes, so the speaker's connection is never blocked", async () => {
    let finish: (value: { text: string }) => void = () => undefined;
    const { service, events } = setup({ transcribe: () => new Promise((resolve) => (finish = resolve)) });
    const transmission = await service.ingestUpload({ channelId: "general", speaker, wav: wav() });
    expect(transmission.status).toBe("transcribing");
    expect(events.map((event) => event.kind)).toEqual(["created"]);
    finish({ text: "done" });
    await service.drain();
    expect(events.map((event) => event.kind)).toEqual(["created", "ready"]);
  });

  it("ignores clips too short to contain speech", async () => {
    const transcribe = vi.fn();
    const { service } = setup({ transcribe });
    const now = new Date();
    const result = await service.ingestLiveClip({
      transmissionId: "t1",
      channelId: "general",
      speaker,
      startedAt: now,
      endedAt: now,
      sampleRate: 16_000,
      pcm: pcm(50),
    });
    expect(result).toBeNull();
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("publishes transcript.failed instead of leaving a gap when the provider fails", async () => {
    const { service, events, repository, errors } = setup({
      transcribe: () => Promise.reject(new Error("provider down")),
    });
    const upload = await service.ingestUpload({ channelId: "general", speaker, wav: wav() });
    await service.drain();
    expect(events.at(-1)?.kind).toBe("failed");
    expect((await repository.get("general", upload.id))?.failureReason).toBe("Transcription is unavailable right now");
    expect(errors).toHaveLength(1);
  });

  it("caps concurrent transcriptions and fails clips beyond the waiting limit", async () => {
    let active = 0;
    let peak = 0;
    const transcribe = async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active -= 1;
      return { text: "ok" };
    };
    const { service, events } = setup({ transcribe }, { maxConcurrent: 2, maxWaiting: 2 });
    for (let index = 0; index < 6; index += 1) {
      await service.ingestUpload({ channelId: "general", speaker, wav: wav() });
    }
    await service.drain();
    expect(peak).toBe(2);
    const outcomes = events.filter((event) => event.kind !== "created").map((event) => event.kind);
    expect(outcomes.filter((kind) => kind === "ready")).toHaveLength(4);
    expect(outcomes.filter((kind) => kind === "failed")).toHaveLength(2);
  });

  it("rejects uploads that are not PCM WAV or are too long", async () => {
    const { service } = setup({ transcribe: () => Promise.resolve({ text: "" }) });
    await expect(
      service.ingestUpload({ channelId: "general", speaker, wav: new TextEncoder().encode("not audio") }),
    ).rejects.toThrow("PCM WAV");
    await expect(
      service.ingestUpload({ channelId: "general", speaker, wav: encodePcm16Wav(pcm(61_000, 8_000), 8_000) }),
    ).rejects.toThrow("between");
  });
});
