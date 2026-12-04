import { beforeEach, describe, expect, it } from "vitest";
import { FloorService, type FloorHolder, type FloorReleaseReason } from "@modules/floor";
import { InMemoryFloorLocks } from "../support/in-memory-adapters";

type Event = { kind: "taken" | "released" | "denied"; sessionId: string | null; reason?: FloorReleaseReason };

describe("FloorService", () => {
  let now = 1_000;
  let events: Event[];
  let service: FloorService;
  const alice = { sessionId: "s-alice", user: { id: "u1", name: "Alice" } };
  const bob = { sessionId: "s-bob", user: { id: "u2", name: "Bob" } };

  beforeEach(() => {
    now = 1_000;
    events = [];
    let id = 0;
    service = new FloorService(
      new InMemoryFloorLocks(() => now),
      {
        taken: (_channel, holder: FloorHolder) => {
          events.push({ kind: "taken", sessionId: holder.sessionId });
          return Promise.resolve();
        },
        released: (_channel, holder: FloorHolder, reason) => {
          events.push({ kind: "released", sessionId: holder.sessionId, reason });
          return Promise.resolve();
        },
        denied: (_channel, holder) => {
          events.push({ kind: "denied", sessionId: holder?.sessionId ?? null });
          return Promise.resolve();
        },
      },
      { leaseMs: 5_000, maxTransmissionMs: 60_000 },
      () => now,
      () => `t${++id}`,
    );
  });

  it("grants a free floor and denies everyone else while it is held", async () => {
    const first = await service.request("general", alice);
    const second = await service.request("general", bob);
    expect(first).toMatchObject({ granted: true, holder: { sessionId: "s-alice", transmissionId: "t1" } });
    expect(second).toMatchObject({ granted: false, holder: { sessionId: "s-alice" } });
    expect(events.map((event) => event.kind)).toEqual(["taken", "denied"]);
  });

  it("keeps floors of different channels independent", async () => {
    expect((await service.request("general", alice)).granted).toBe(true);
    expect((await service.request("ops", bob)).granted).toBe(true);
  });

  it("is idempotent for the current holder", async () => {
    await service.request("general", alice);
    const again = await service.request("general", alice);
    expect(again).toMatchObject({ granted: true, holder: { transmissionId: "t1" } });
  });

  it("only lets the holder release, and announces the release", async () => {
    await service.request("general", alice);
    expect(await service.release("general", bob.sessionId, "released")).toBeNull();
    expect(await service.release("general", alice.sessionId, "released")).not.toBeNull();
    expect(events.at(-1)).toEqual({ kind: "released", sessionId: "s-alice", reason: "released" });
    expect((await service.request("general", bob)).granted).toBe(true);
  });

  it("lets the lease expire when the holder stops renewing", async () => {
    await service.request("general", alice);
    now += 4_000;
    expect(await service.renew("general", alice.sessionId)).toBe(true);
    now += 4_000;
    expect(await service.current("general")).not.toBeNull();
    now += 1_001;
    expect(await service.current("general")).toBeNull();
    expect(await service.renew("general", alice.sessionId)).toBe(false);
  });

  it("announces an expired holder exactly once when reaping", async () => {
    await service.request("general", alice);
    now += 6_000;
    await service.reapExpired(["general"]);
    await service.reapExpired(["general"]);
    const released = events.filter((event) => event.kind === "released");
    expect(released).toEqual([{ kind: "released", sessionId: "s-alice", reason: "expired" }]);
  });

  it("announces the expired holder before granting the floor to the next speaker", async () => {
    await service.request("general", alice);
    now += 6_000;
    await service.request("general", bob);
    expect(events.slice(-2)).toEqual([
      { kind: "released", sessionId: "s-alice", reason: "expired" },
      { kind: "taken", sessionId: "s-bob" },
    ]);
  });

  it("still announces a release when the holder releases after its lease lapsed", async () => {
    await service.request("general", alice);
    now += 6_000;
    expect(await service.release("general", alice.sessionId, "released")).not.toBeNull();
    await service.reapExpired(["general"]);
    expect(events.filter((event) => event.kind === "released")).toHaveLength(1);
  });
});
