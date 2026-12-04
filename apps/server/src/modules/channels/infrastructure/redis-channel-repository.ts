import type { Redis } from "ioredis";
import { z } from "zod";
import type { Channel } from "../domain/channel";
import type { ChannelRepository } from "../ports/channel-repository";

const MAX_CHANNELS = 500;

const keys = {
  channel: (id: string) => `walkie:channels:${id}`,
  index: "walkie:channels:index",
};

const storedChannelSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.iso.datetime(),
  createdBy: z.object({ id: z.string(), name: z.string() }).nullable(),
});

function serialise(channel: Channel): string {
  return JSON.stringify({ ...channel, createdAt: channel.createdAt.toISOString() });
}

function deserialise(value: string): Channel {
  const stored = storedChannelSchema.parse(JSON.parse(value));
  return { ...stored, createdAt: new Date(stored.createdAt) };
}

export class RedisChannelRepository implements ChannelRepository {
  constructor(private readonly redis: Redis) {}

  async create(channel: Channel): Promise<boolean> {
    const created = await this.redis.set(keys.channel(channel.id), serialise(channel), "NX");
    if (created === null) {
      return false;
    }
    await this.redis.zadd(keys.index, channel.createdAt.getTime(), channel.id);
    return true;
  }

  async get(id: string): Promise<Channel | null> {
    const value = await this.redis.get(keys.channel(id));
    return value === null ? null : deserialise(value);
  }

  async delete(id: string): Promise<boolean> {
    const results = await this.redis.multi().del(keys.channel(id)).zrem(keys.index, id).exec();
    const deleted = results?.[0]?.[1];
    return typeof deleted === "number" && deleted > 0;
  }

  async list(): Promise<Channel[]> {
    const ids = await this.redis.zrange(keys.index, 0, MAX_CHANNELS - 1);
    if (ids.length === 0) {
      return [];
    }
    const values = await this.redis.mget(ids.map((id) => keys.channel(id)));
    return values.filter((value): value is string => value !== null).map(deserialise);
  }
}
