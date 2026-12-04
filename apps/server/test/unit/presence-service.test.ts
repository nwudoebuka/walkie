import { describe, expect, it } from "vitest";
import { PresenceService } from "@modules/presence";
import { InMemoryPresence } from "../support/in-memory-adapters";

describe("PresenceService", () => {
  const setup = () => {
    let now = 0;
    const published: string[][] = [];
    const service = new PresenceService(
      new InMemoryPresence(),
      {
        membersChanged: (_channelId, users) => {
          published.push(users.map((user) => user.name));
          return Promise.resolve();
        },
      },
      90_000,
      () => now,
    );
    return { service, published, advance: (ms: number) => (now += ms) };
  };

  it("publishes the member list on join and leave", async () => {
    const { service, published } = setup();
    await service.join("general", { id: "s1", user: { id: "u1", name: "Alice" } });
    await service.join("general", { id: "s2", user: { id: "u2", name: "Bob" } });
    await service.leave("general", "s1");
    expect(published).toEqual([["Alice"], ["Alice", "Bob"], ["Bob"]]);
  });

  it("lists a user once when they are connected from two devices", async () => {
    const { service } = setup();
    await service.join("general", { id: "phone", user: { id: "u1", name: "Alice" } });
    await service.join("general", { id: "tablet", user: { id: "u1", name: "Alice" } });
    expect(await service.users("general")).toEqual([{ id: "u1", name: "Alice" }]);
  });

  it("drops members nobody refreshed, e.g. from a crashed node, and announces it", async () => {
    const { service, published, advance } = setup();
    await service.join("general", { id: "local", user: { id: "u1", name: "Alice" } });
    await service.join("general", { id: "remote", user: { id: "u2", name: "Bob" } });
    advance(60_000);
    await service.heartbeat("general", ["local"]);
    advance(60_000);
    await service.heartbeat("general", ["local"]);
    expect(await service.users("general")).toEqual([{ id: "u1", name: "Alice" }]);
    expect(published.at(-1)).toEqual(["Alice"]);
  });
});
