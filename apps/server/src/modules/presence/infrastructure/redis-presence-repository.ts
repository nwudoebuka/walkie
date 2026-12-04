import type { Redis } from "ioredis";
import { z } from "zod";
import type { PresenceMember } from "../domain/presence";
import type { PresenceRepository } from "../ports/presence-repository";

const keys = {
  expiry: (channelId: string) => `walkie:presence:{${channelId}}:expiry`,
  members: (channelId: string) => `walkie:presence:{${channelId}}:members`,
};

const memberSchema = z.object({
  sessionId: z.string(),
  user: z.object({ id: z.string(), name: z.string() }),
  joinedAt: z.number(),
});

const PRUNE_SCRIPT = `
local expired = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if #expired == 0 then return 0 end
redis.call('ZREM', KEYS[1], unpack(expired))
redis.call('HDEL', KEYS[2], unpack(expired))
return #expired
`;

export class RedisPresenceRepository implements PresenceRepository {
  constructor(private readonly redis: Redis) {}

  async add(channelId: string, member: PresenceMember, expiresAt: number): Promise<void> {
    await this.redis
      .multi()
      .hset(keys.members(channelId), member.sessionId, JSON.stringify(member))
      .zadd(keys.expiry(channelId), expiresAt, member.sessionId)
      .exec();
  }

  async remove(channelId: string, sessionId: string): Promise<void> {
    await this.redis
      .multi()
      .zrem(keys.expiry(channelId), sessionId)
      .hdel(keys.members(channelId), sessionId)
      .exec();
  }

  async refresh(channelId: string, sessionIds: readonly string[], expiresAt: number): Promise<void> {
    const pairs = sessionIds.flatMap((sessionId) => [expiresAt, sessionId]);
    await this.redis.zadd(keys.expiry(channelId), "XX", ...pairs);
  }

  async list(channelId: string, now: number): Promise<PresenceMember[]> {
    const sessionIds = await this.redis.zrangebyscore(keys.expiry(channelId), `(${now}`, "+inf");
    if (sessionIds.length === 0) {
      return [];
    }
    const values = await this.redis.hmget(keys.members(channelId), ...sessionIds);
    return values
      .filter((value): value is string => value !== null)
      .map((value) => memberSchema.parse(JSON.parse(value)));
  }

  async prune(channelId: string, now: number): Promise<number> {
    const removed = await this.redis.eval(PRUNE_SCRIPT, 2, keys.expiry(channelId), keys.members(channelId), now);
    return typeof removed === "number" ? removed : 0;
  }
}
