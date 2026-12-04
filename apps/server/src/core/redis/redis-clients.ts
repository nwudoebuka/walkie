import { Redis } from "ioredis";

interface RedisClients {
  readonly command: Redis;
  readonly subscriber: Redis;
}

export function createRedisClients(url: string): RedisClients {
  const command = new Redis(url, { maxRetriesPerRequest: 3, connectionName: "walkie:command" });
  const subscriber = new Redis(url, { maxRetriesPerRequest: null, connectionName: "walkie:subscriber" });
  return { command, subscriber };
}

export async function closeRedisClients(clients: RedisClients): Promise<void> {
  await Promise.allSettled([clients.command.quit(), clients.subscriber.quit()]);
}
