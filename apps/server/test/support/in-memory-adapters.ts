import type { Env } from "@core/config/env";
import { StubSpeechToText, StubSummarizer } from "./stub-ai";
import type { AdapterFactory, Adapters } from "@core/di/adapters";
import type { RequestQueue } from "@core/queue";
import type { PubSub, PubSubHandler } from "@core/redis";
import type { Channel, ChannelRepository } from "@modules/channels";
import type { AcquireResult, FloorHolder, FloorLockRepository } from "@modules/floor";
import type { PresenceMember, PresenceRepository } from "@modules/presence";
import {
  type SpeechToText,
  type Transmission,
  type TransmissionPage,
  type TransmissionRepository,
} from "@modules/transcription";
import { type Summarizer, type SummaryInput, type SummaryOutput } from "@modules/summary";

export class InMemoryPubSub implements PubSub {
  private readonly handlers = new Map<string, Set<PubSubHandler>>();

  publish(topic: string, message: Buffer | string): Promise<void> {
    const bytes = typeof message === "string" ? Buffer.from(message) : message;
    for (const handler of this.handlers.get(topic) ?? []) {
      queueMicrotask(() => {
        handler(bytes);
      });
    }
    return Promise.resolve();
  }

  subscribe(topic: string, handler: PubSubHandler): Promise<void> {
    const set = this.handlers.get(topic) ?? new Set<PubSubHandler>();
    set.add(handler);
    this.handlers.set(topic, set);
    return Promise.resolve();
  }

  unsubscribe(topic: string, handler: PubSubHandler): Promise<void> {
    this.handlers.get(topic)?.delete(handler);
    return Promise.resolve();
  }

  close(): Promise<void> {
    this.handlers.clear();
    return Promise.resolve();
  }
}

export class InMemoryFloorLocks implements FloorLockRepository {
  private readonly leases = new Map<string, { holder: FloorHolder; expiresAt: number }>();
  private readonly last = new Map<string, FloorHolder>();

  constructor(private readonly now: () => number = Date.now) {}

  tryAcquire(channelId: string, holder: FloorHolder, leaseMs: number): Promise<AcquireResult> {
    const current = this.live(channelId);
    if (current !== null) {
      return Promise.resolve({ acquired: false, holder: current });
    }
    const previous = this.last.get(channelId) ?? null;
    this.leases.set(channelId, { holder, expiresAt: this.now() + leaseMs });
    this.last.set(channelId, holder);
    return Promise.resolve({ acquired: true, previous });
  }

  renew(channelId: string, sessionId: string, leaseMs: number): Promise<boolean> {
    const current = this.live(channelId);
    if (current?.sessionId !== sessionId) {
      return Promise.resolve(false);
    }
    this.leases.set(channelId, { holder: current, expiresAt: this.now() + leaseMs });
    return Promise.resolve(true);
  }

  release(channelId: string, sessionId: string): Promise<FloorHolder | null> {
    const current = this.live(channelId);
    if (current !== null) {
      if (current.sessionId !== sessionId) {
        return Promise.resolve(null);
      }
      this.leases.delete(channelId);
      this.last.delete(channelId);
      return Promise.resolve(current);
    }
    const last = this.last.get(channelId);
    if (last?.sessionId === sessionId) {
      this.last.delete(channelId);
      return Promise.resolve(last);
    }
    return Promise.resolve(null);
  }

  current(channelId: string): Promise<FloorHolder | null> {
    return Promise.resolve(this.live(channelId));
  }

  reapExpired(channelId: string): Promise<FloorHolder | null> {
    if (this.live(channelId) !== null) {
      return Promise.resolve(null);
    }
    const last = this.last.get(channelId) ?? null;
    this.last.delete(channelId);
    return Promise.resolve(last);
  }

  private live(channelId: string): FloorHolder | null {
    const lease = this.leases.get(channelId);
    if (lease === undefined || lease.expiresAt <= this.now()) {
      this.leases.delete(channelId);
      return null;
    }
    return lease.holder;
  }
}

export class InMemoryPresence implements PresenceRepository {
  private readonly channels = new Map<string, Map<string, { member: PresenceMember; expiresAt: number }>>();

  add(channelId: string, member: PresenceMember, expiresAt: number): Promise<void> {
    this.channel(channelId).set(member.sessionId, { member, expiresAt });
    return Promise.resolve();
  }

  remove(channelId: string, sessionId: string): Promise<void> {
    this.channel(channelId).delete(sessionId);
    return Promise.resolve();
  }

  refresh(channelId: string, sessionIds: readonly string[], expiresAt: number): Promise<void> {
    const channel = this.channel(channelId);
    for (const sessionId of sessionIds) {
      const entry = channel.get(sessionId);
      if (entry !== undefined) {
        channel.set(sessionId, { ...entry, expiresAt });
      }
    }
    return Promise.resolve();
  }

  list(channelId: string, now: number): Promise<PresenceMember[]> {
    return Promise.resolve(
      [...this.channel(channelId).values()].filter((entry) => entry.expiresAt > now).map((entry) => entry.member),
    );
  }

  prune(channelId: string, now: number): Promise<number> {
    const channel = this.channel(channelId);
    let removed = 0;
    for (const [sessionId, entry] of channel) {
      if (entry.expiresAt <= now) {
        channel.delete(sessionId);
        removed += 1;
      }
    }
    return Promise.resolve(removed);
  }

  private channel(channelId: string): Map<string, { member: PresenceMember; expiresAt: number }> {
    const existing = this.channels.get(channelId);
    if (existing !== undefined) {
      return existing;
    }
    const created = new Map<string, { member: PresenceMember; expiresAt: number }>();
    this.channels.set(channelId, created);
    return created;
  }
}

export class InMemoryChannels implements ChannelRepository {
  private readonly channels = new Map<string, Channel>();

  create(channel: Channel): Promise<boolean> {
    if (this.channels.has(channel.id)) {
      return Promise.resolve(false);
    }
    this.channels.set(channel.id, channel);
    return Promise.resolve(true);
  }

  get(id: string): Promise<Channel | null> {
    return Promise.resolve(this.channels.get(id) ?? null);
  }

  list(): Promise<Channel[]> {
    return Promise.resolve([...this.channels.values()]);
  }

  delete(id: string): Promise<boolean> {
    return Promise.resolve(this.channels.delete(id));
  }
}

export class InMemoryTransmissions implements TransmissionRepository {
  readonly items = new Map<string, Transmission>();

  save(transmission: Transmission): Promise<void> {
    this.items.set(transmission.id, transmission);
    return Promise.resolve();
  }

  get(channelId: string, id: string): Promise<Transmission | null> {
    const found = this.items.get(id);
    return Promise.resolve(found?.channelId === channelId ? found : null);
  }

  list(channelId: string, limit: number, before: Date | null): Promise<TransmissionPage> {
    const matching = this.byChannel(channelId)
      .filter((item) => before === null || item.startedAt < before)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    const items = matching.slice(0, limit);
    const last = items.at(-1);
    return Promise.resolve({
      items,
      nextBefore: matching.length > limit && last !== undefined ? last.startedAt : null,
    });
  }

  listSince(channelId: string, since: Date, limit: number): Promise<Transmission[]> {
    return Promise.resolve(
      this.byChannel(channelId)
        .filter((item) => item.startedAt >= since)
        .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
        .slice(-limit),
    );
  }

  deleteChannel(channelId: string): Promise<void> {
    for (const item of this.byChannel(channelId)) {
      this.items.delete(item.id);
    }
    return Promise.resolve();
  }

  private byChannel(channelId: string): Transmission[] {
    return [...this.items.values()].filter((item) => item.channelId === channelId);
  }
}

export class InMemoryRequestQueue<In, Out> implements RequestQueue<In, Out> {
  private handler: ((data: In) => Promise<Out>) | null = null;

  request(data: In): Promise<Out> {
    if (this.handler === null) {
      return Promise.reject(new Error("no worker"));
    }
    return this.handler(data);
  }

  serve(handler: (data: In) => Promise<Out>): void {
    this.handler = handler;
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

export interface InMemoryOverrides {
  readonly speechToText?: SpeechToText;
  readonly summarizer?: Summarizer;
}

export interface InMemoryWorld extends Adapters {
  readonly transmissionMemory: InMemoryTransmissions;
}

export function inMemoryAdapters(overrides: InMemoryOverrides = {}): { factory: AdapterFactory; world: () => InMemoryWorld } {
  let world: InMemoryWorld | null = null;
  const factory: AdapterFactory = () => {
    const transmissions = new InMemoryTransmissions();
    world = {
      pubsub: new InMemoryPubSub(),
      floorLocks: new InMemoryFloorLocks(),
      presence: new InMemoryPresence(),
      channels: new InMemoryChannels(),
      transmissions,
      speechToText: overrides.speechToText ?? new StubSpeechToText(),
      summarizer: overrides.summarizer ?? new StubSummarizer(),
      summaryQueue: new InMemoryRequestQueue<SummaryInput, SummaryOutput>(),
      rateLimitRedis: null,
      readinessChecks: { redis: () => Promise.resolve() },
      close: () => Promise.resolve(),
      transmissionMemory: transmissions,
    };
    return world;
  };
  return {
    factory,
    world: () => {
      if (world === null) {
        throw new Error("adapters not created yet");
      }
      return world;
    },
  };
}

export function testEnv(overrides: Partial<Record<keyof Env, string>> = {}): Record<string, string> {
  return {
    NODE_ENV: "test",
    PORT: "0",
    HOST: "127.0.0.1",
    LOG_LEVEL: "silent",
    REDIS_URL: "redis://localhost:6379",
    JWT_SECRET: "test-secret-that-is-long-enough-1234567890",
    OPENAI_API_KEY: "test-key-never-used",
    FLOOR_LEASE_MS: "1500",
    MAX_TRANSMISSION_MS: "10000",
    HEARTBEAT_INTERVAL_MS: "60000",
    ...overrides,
  };
}
