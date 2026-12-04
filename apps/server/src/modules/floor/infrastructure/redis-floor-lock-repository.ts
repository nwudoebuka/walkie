import type { Redis } from "ioredis";
import { z } from "zod";
import type { FloorHolder } from "../domain/floor";
import type { AcquireResult, FloorLockRepository } from "../ports/floor-lock-repository";

/** The hash tag keeps both keys of a channel in one cluster slot, which multi-key scripts require. */
const keys = {
  lease: (channelId: string) => `walkie:floor:{${channelId}}`,
  last: (channelId: string) => `walkie:floor:{${channelId}}:last`,
};

const holderSchema = z.object({
  sessionId: z.string(),
  user: z.object({ id: z.string(), name: z.string() }),
  transmissionId: z.string(),
  grantedAt: z.number(),
});

const ACQUIRE_SCRIPT = `
if redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2]) then
  local previous = redis.call('GET', KEYS[2])
  redis.call('SET', KEYS[2], ARGV[1])
  return {1, previous}
end
return {0, redis.call('GET', KEYS[1])}
`;

const RENEW_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if not value or cjson.decode(value).sessionId ~= ARGV[1] then return 0 end
redis.call('PEXPIRE', KEYS[1], ARGV[2])
return 1
`;

const RELEASE_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if value then
  if cjson.decode(value).sessionId ~= ARGV[1] then return false end
  redis.call('DEL', KEYS[1])
  if redis.call('GET', KEYS[2]) == value then redis.call('DEL', KEYS[2]) end
  return value
end
local last = redis.call('GET', KEYS[2])
if last and cjson.decode(last).sessionId == ARGV[1] then
  redis.call('DEL', KEYS[2])
  return last
end
return false
`;

const REAP_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 1 then return false end
local last = redis.call('GET', KEYS[2])
if last then redis.call('DEL', KEYS[2]) end
return last
`;

function parseHolder(value: unknown): FloorHolder | null {
  if (typeof value !== "string") {
    return null;
  }
  return holderSchema.parse(JSON.parse(value));
}

const acquireReplySchema = z.tuple([z.number(), z.string().nullable().optional()]);

export class RedisFloorLockRepository implements FloorLockRepository {
  constructor(private readonly redis: Redis) {}

  async tryAcquire(channelId: string, holder: FloorHolder, leaseMs: number): Promise<AcquireResult> {
    const reply = await this.redis.eval(
      ACQUIRE_SCRIPT,
      2,
      keys.lease(channelId),
      keys.last(channelId),
      JSON.stringify(holder),
      leaseMs,
    );
    const [acquired, other] = acquireReplySchema.parse(reply);
    const otherHolder = parseHolder(other);
    return acquired === 1 ? { acquired: true, previous: otherHolder } : { acquired: false, holder: otherHolder };
  }

  async renew(channelId: string, sessionId: string, leaseMs: number): Promise<boolean> {
    const reply = await this.redis.eval(RENEW_SCRIPT, 1, keys.lease(channelId), sessionId, leaseMs);
    return reply === 1;
  }

  async release(channelId: string, sessionId: string): Promise<FloorHolder | null> {
    const reply = await this.redis.eval(RELEASE_SCRIPT, 2, keys.lease(channelId), keys.last(channelId), sessionId);
    return parseHolder(reply);
  }

  async current(channelId: string): Promise<FloorHolder | null> {
    return parseHolder(await this.redis.get(keys.lease(channelId)));
  }

  async reapExpired(channelId: string): Promise<FloorHolder | null> {
    const reply = await this.redis.eval(REAP_SCRIPT, 2, keys.lease(channelId), keys.last(channelId));
    return parseHolder(reply);
  }
}
