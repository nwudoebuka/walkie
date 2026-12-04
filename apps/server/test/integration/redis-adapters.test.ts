import { Redis } from "ioredis";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLogger } from "@core/logging";
import { RedisPubSub } from "@core/redis";
import { RedisChannelRepository } from "@modules/channels";
import { RedisFloorLockRepository, type FloorHolder } from "@modules/floor";
import { RedisPresenceRepository } from "@modules/presence";
import { RedisTransmissionRepository } from "@modules/transcription";
import { waitUntil } from "../support/ws-client";

const redisUrl = process.env.REDIS_URL_TEST;

const holder = (sessionId: string, transmissionId: string): FloorHolder => ({
  sessionId,
  user: { id: `u-${sessionId}`, name: sessionId },
  transmissionId,
  grantedAt: Date.now(),
});

describe.skipIf(redisUrl === undefined)("Redis adapters (needs REDIS_URL_TEST)", () => {
  let redis: Redis;
  let subscriber: Redis;
  const channel = `test-${Date.now()}`;

  beforeAll(() => {
    redis = new Redis(redisUrl ?? "");
    subscriber = new Redis(redisUrl ?? "");
  });

  beforeEach(async () => {
    const keys = await redis.keys(`walkie:*{${channel}}*`);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  });

  afterAll(async () => {
    await Promise.all([redis.quit(), subscriber.quit()]);
  });

  it("floor lease: exclusive acquire, holder-only renew and compare-and-delete release", async () => {
    const locks = new RedisFloorLockRepository(redis);
    expect(await locks.tryAcquire(channel, holder("a", "t1"), 5_000)).toEqual({ acquired: true, previous: null });
    expect(await locks.tryAcquire(channel, holder("b", "t2"), 5_000)).toMatchObject({
      acquired: false,
      holder: { sessionId: "a" },
    });
    expect(await locks.renew(channel, "b", 5_000)).toBe(false);
    expect(await locks.renew(channel, "a", 5_000)).toBe(true);
    expect(await locks.release(channel, "b")).toBeNull();
    expect(await locks.release(channel, "a")).toMatchObject({ transmissionId: "t1" });
    expect(await locks.current(channel)).toBeNull();
    expect(await locks.reapExpired(channel)).toBeNull();
  });

  it("floor lease: expiry is reaped exactly once", async () => {
    const locks = new RedisFloorLockRepository(redis);
    await locks.tryAcquire(channel, holder("a", "t1"), 100);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(await locks.current(channel)).toBeNull();
    const reaped = await Promise.all([locks.reapExpired(channel), locks.reapExpired(channel)]);
    expect(reaped.filter((value) => value !== null)).toHaveLength(1);
  });

  it("floor lease: a new acquire reports the unannounced expired holder", async () => {
    const locks = new RedisFloorLockRepository(redis);
    await locks.tryAcquire(channel, holder("a", "t1"), 100);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(await locks.tryAcquire(channel, holder("b", "t2"), 5_000)).toMatchObject({
      acquired: true,
      previous: { sessionId: "a" },
    });
  });

  it("presence: expiry-scored membership with pruning", async () => {
    const presence = new RedisPresenceRepository(redis);
    const now = Date.now();
    await presence.add(channel, { sessionId: "s1", user: { id: "u1", name: "A" }, joinedAt: now }, now + 1_000);
    await presence.add(channel, { sessionId: "s2", user: { id: "u2", name: "B" }, joinedAt: now }, now + 10_000);
    await presence.refresh(channel, ["s1", "ghost"], now + 20_000);
    expect((await presence.list(channel, now + 5_000)).map((member) => member.sessionId).sort()).toEqual(["s1", "s2"]);
    expect(await presence.prune(channel, now + 15_000)).toBe(1);
    expect((await presence.list(channel, now + 15_000)).map((member) => member.sessionId)).toEqual(["s1"]);
  });

  it("channels: delete removes the channel and its index entry, once", async () => {
    const channels = new RedisChannelRepository(redis);
    const created = { id: channel, name: "Test", description: null, createdAt: new Date(), createdBy: null };
    expect(await channels.create(created)).toBe(true);

    expect(await channels.delete(channel)).toBe(true);
    expect(await channels.get(channel)).toBeNull();
    expect((await channels.list()).map((item) => item.id)).not.toContain(channel);
    expect(await channels.delete(channel)).toBe(false);
  });

  it("transmissions: deleting a channel's history removes every item and the index", async () => {
    const transmissions = new RedisTransmissionRepository(redis, 60_000);
    for (const id of ["t1", "t2"]) {
      await transmissions.save({
        id,
        channelId: channel,
        speaker: { id: "u1", name: "Ada" },
        source: "live",
        startedAt: new Date(),
        endedAt: new Date(),
        durationMs: 1_000,
        status: "ready",
        transcript: "hello",
        failureReason: null,
      });
    }

    await transmissions.deleteChannel(channel);

    expect((await transmissions.list(channel, 10, null)).items).toEqual([]);
    expect(await redis.keys(`walkie:transmission*{${channel}}*`)).toEqual([]);
  });

  it("pub/sub fans binary messages out to every subscriber", async () => {
    const logger = createLogger("silent");
    const pubsub = new RedisPubSub(redis, subscriber, logger);
    const received: Buffer[] = [];
    await pubsub.subscribe(`walkie:test:${channel}`, (message) => received.push(message));
    await pubsub.publish(`walkie:test:${channel}`, Buffer.from([0, 1, 2, 255]));
    await waitUntil(() => received.length === 1);
    expect([...(received[0] ?? [])]).toEqual([0, 1, 2, 255]);
    await pubsub.close();
  });
});
