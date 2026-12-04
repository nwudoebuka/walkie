import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FloorService } from "@modules/floor";
import { TransmissionService, type FinishedClip as Clip } from "@modules/relay";
import { InMemoryFloorLocks } from "../support/in-memory-adapters";

const frame = (sequence: number, bytes = 320) => ({
  sequence,
  sampleRate: 16_000,
  payload: new Uint8Array(bytes).fill(sequence % 255),
});

describe("TransmissionService", () => {
  let clips: Clip[];
  let fanned: number;
  let released: string[];
  let service: TransmissionService;
  const alice = { id: "s-alice", user: { id: "u1", name: "Alice" }, channelId: "general" };
  const bob = { id: "s-bob", user: { id: "u2", name: "Bob" }, channelId: "general" };

  beforeEach(() => {
    vi.useFakeTimers();
    clips = [];
    fanned = 0;
    released = [];
    const floor = new FloorService(
      new InMemoryFloorLocks(() => Date.now()),
      {
        taken: () => Promise.resolve(),
        released: (_channel, _holder, reason) => {
          released.push(reason);
          return Promise.resolve();
        },
        denied: () => Promise.resolve(),
      },
      { leaseMs: 3_000, maxTransmissionMs: 10_000 },
    );
    service = new TransmissionService(
      floor,
      {
        publish: () => {
          fanned += 1;
          return Promise.resolve();
        },
      },
      {
        submit: (clip) => {
          clips.push(clip);
          return Promise.resolve();
        },
      },
      {
        frameAccepted: () => undefined,
        frameRejected: () => undefined,
        transmissionStarted: () => undefined,
        transmissionEnded: () => undefined,
        error: () => undefined,
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("refuses the floor to a session that has not joined the channel", async () => {
    expect(await service.start({ ...alice, channelId: null }, "general")).toMatchObject({
      granted: false,
      reason: "not_in_channel",
    });
  });

  it("relays frames from the holder only and submits the clip on release", async () => {
    const granted = await service.start(alice, "general");
    expect(granted.granted).toBe(true);
    expect(await service.start(bob, "general")).toMatchObject({ granted: false, reason: "busy", speaker: alice.user });

    expect(await service.receiveFrame(alice.id, frame(0), new Uint8Array(1))).toBe("accepted");
    expect(await service.receiveFrame(alice.id, frame(1), new Uint8Array(1))).toBe("accepted");
    expect(await service.receiveFrame(bob.id, frame(0), new Uint8Array(1))).toBe("no_floor");
    expect(await service.receiveFrame(alice.id, frame(1), new Uint8Array(1))).toBe("duplicate");
    expect(fanned).toBe(2);

    await service.stop(alice.id, "released");
    expect(released).toEqual(["released"]);
    expect(clips).toHaveLength(1);
    expect(clips[0]?.pcm.byteLength).toBe(640);
    expect(clips[0]?.sampleRate).toBe(16_000);
    expect(await service.start(bob, "general")).toMatchObject({ granted: true });
  });

  it("rejects a sample-rate change mid-transmission", async () => {
    await service.start(alice, "general");
    await service.receiveFrame(alice.id, frame(0), new Uint8Array(1));
    expect(await service.receiveFrame(alice.id, { ...frame(1), sampleRate: 48_000 }, new Uint8Array(1))).toBe(
      "sample_rate_mismatch",
    );
  });

  it("ends a transmission that goes silent for a whole lease", async () => {
    await service.start(alice, "general");
    await service.receiveFrame(alice.id, frame(0), new Uint8Array(1));
    await vi.advanceTimersByTimeAsync(3_001);
    expect(await service.receiveFrame(alice.id, frame(1), new Uint8Array(1))).toBe("no_floor");
    expect(released).toEqual(["expired"]);
    expect(clips).toHaveLength(1);
  });

  it("renews the lease while frames keep arriving and cuts off at the maximum duration", async () => {
    await service.start(alice, "general");
    for (let sequence = 0; sequence < 95; sequence += 1) {
      await vi.advanceTimersByTimeAsync(100);
      await service.receiveFrame(alice.id, frame(sequence), new Uint8Array(1));
    }
    expect(released).toEqual([]);
    await vi.advanceTimersByTimeAsync(600);
    expect(await service.receiveFrame(alice.id, frame(95), new Uint8Array(1))).toBe("no_floor");
    expect(released).toEqual(["max_duration"]);
  });

  it("does not submit a clip when no audio arrived", async () => {
    await service.start(alice, "general");
    await service.stop(alice.id, "released");
    expect(clips).toEqual([]);
    expect(released).toEqual(["released"]);
  });
});
