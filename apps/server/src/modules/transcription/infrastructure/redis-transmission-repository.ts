import type { Redis } from "ioredis";
import { z } from "zod";
import type { Transmission } from "../domain/transmission";
import type { TransmissionPage, TransmissionRepository } from "../ports/transcription-ports";

const keys = {
  transmission: (channelId: string, id: string) => `walkie:transmission:{${channelId}}:${id}`,
  index: (channelId: string) => `walkie:transmissions:{${channelId}}`,
};

const storedSchema = z.object({
  id: z.string(),
  channelId: z.string(),
  speaker: z.object({ id: z.string(), name: z.string() }),
  source: z.enum(["live", "upload"]),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  durationMs: z.number(),
  status: z.enum(["transcribing", "ready", "failed"]),
  transcript: z.string().nullable(),
  failureReason: z.string().nullable(),
});

function serialise(transmission: Transmission): string {
  return JSON.stringify({
    ...transmission,
    startedAt: transmission.startedAt.toISOString(),
    endedAt: transmission.endedAt.toISOString(),
  });
}

function deserialise(value: string): Transmission {
  const stored = storedSchema.parse(JSON.parse(value));
  return { ...stored, startedAt: new Date(stored.startedAt), endedAt: new Date(stored.endedAt) };
}

export class RedisTransmissionRepository implements TransmissionRepository {
  constructor(
    private readonly redis: Redis,
    private readonly retentionMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  async save(transmission: Transmission): Promise<void> {
    const { channelId, id } = transmission;
    await this.redis
      .multi()
      .set(keys.transmission(channelId, id), serialise(transmission), "PX", this.retentionMs)
      .zadd(keys.index(channelId), transmission.startedAt.getTime(), id)
      .zremrangebyscore(keys.index(channelId), "-inf", this.now() - this.retentionMs)
      .exec();
  }

  async deleteChannel(channelId: string): Promise<void> {
    const ids = await this.redis.zrange(keys.index(channelId), 0, -1);
    await this.redis.del(keys.index(channelId), ...ids.map((id) => keys.transmission(channelId, id)));
  }

  async get(channelId: string, id: string): Promise<Transmission | null> {
    const value = await this.redis.get(keys.transmission(channelId, id));
    return value === null ? null : deserialise(value);
  }

  async list(channelId: string, limit: number, before: Date | null): Promise<TransmissionPage> {
    const max = before === null ? "+inf" : `(${before.getTime()}`;
    const ids = await this.redis.zrevrangebyscore(keys.index(channelId), max, "-inf", "LIMIT", 0, limit + 1);
    const items = await this.load(channelId, ids.slice(0, limit));
    const last = items.at(-1);
    return { items, nextBefore: ids.length > limit && last !== undefined ? last.startedAt : null };
  }

  async listSince(channelId: string, since: Date, limit: number): Promise<Transmission[]> {
    const ids = await this.redis.zrevrangebyscore(keys.index(channelId), "+inf", since.getTime(), "LIMIT", 0, limit);
    return (await this.load(channelId, ids)).reverse();
  }

  private async load(channelId: string, ids: readonly string[]): Promise<Transmission[]> {
    if (ids.length === 0) {
      return [];
    }
    const values = await this.redis.mget(ids.map((id) => keys.transmission(channelId, id)));
    return values.filter((value): value is string => value !== null).map(deserialise);
  }
}
