import type { Redis } from "ioredis";
import { OpenAiClient } from "@core/ai";
import type { Env } from "@core/config/env";
import type { ReadinessCheck } from "@core/http";
import type { Logger } from "@core/logging";
import { BullRequestQueue, type RequestQueue } from "@core/queue";
import { closeRedisClients, createRedisClients, RedisPubSub, type PubSub } from "@core/redis";
import { RedisChannelRepository, type ChannelRepository } from "@modules/channels";
import { RedisFloorLockRepository, type FloorLockRepository } from "@modules/floor";
import { RedisPresenceRepository, type PresenceRepository } from "@modules/presence";
import {
  OpenAiSummarizer,
  SUMMARY_QUEUE,
  summaryInputSchema,
  summaryOutputSchema,
  type Summarizer,
  type SummaryInput,
  type SummaryOutput,
} from "@modules/summary";
import {
  OpenAiSpeechToText,
  RedisTransmissionRepository,
  type SpeechToText,
  type TransmissionRepository,
} from "@modules/transcription";

const TRANSMISSION_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

/** Every piece of infrastructure the server talks to. Tests swap these for in-memory versions. */
export interface Adapters {
  readonly pubsub: PubSub;
  readonly floorLocks: FloorLockRepository;
  readonly presence: PresenceRepository;
  readonly channels: ChannelRepository;
  readonly transmissions: TransmissionRepository;
  readonly speechToText: SpeechToText;
  readonly summarizer: Summarizer;
  readonly summaryQueue: RequestQueue<SummaryInput, SummaryOutput>;
  readonly rateLimitRedis: Redis | null;
  readonly readinessChecks: Readonly<Record<string, ReadinessCheck>>;
  close(): Promise<void>;
}

export type AdapterFactory = (env: Env, logger: Logger) => Adapters;

function aiProviders(env: Env): { speechToText: SpeechToText; summarizer: Summarizer } {
  const client = (maxAttempts: number): OpenAiClient =>
    new OpenAiClient({
      apiKey: env.OPENAI_API_KEY,
      baseUrl: env.OPENAI_BASE_URL,
      timeoutMs: env.AI_TIMEOUT_MS,
      maxAttempts,
    });
  return {
    speechToText: new OpenAiSpeechToText(client(2), env.OPENAI_TRANSCRIPTION_MODEL),
    summarizer: new OpenAiSummarizer(client(2), env.OPENAI_SUMMARY_MODEL),
  };
}

export const createProductionAdapters: AdapterFactory = (env, logger) => {
  const redis = createRedisClients(env.REDIS_URL);
  redis.command.on("error", (error: Error) => {
    logger.error({ err: error }, "redis command connection error");
  });
  redis.subscriber.on("error", (error: Error) => {
    logger.error({ err: error }, "redis subscriber connection error");
  });
  const pubsub = new RedisPubSub(redis.command, redis.subscriber, logger);
  const bull = { redisUrl: env.REDIS_URL, logger };
  const summaryQueue = new BullRequestQueue(SUMMARY_QUEUE, summaryInputSchema, summaryOutputSchema, bull);
  return {
    pubsub,
    floorLocks: new RedisFloorLockRepository(redis.command),
    presence: new RedisPresenceRepository(redis.command),
    channels: new RedisChannelRepository(redis.command),
    transmissions: new RedisTransmissionRepository(redis.command, TRANSMISSION_RETENTION_MS),
    ...aiProviders(env),
    summaryQueue,
    rateLimitRedis: redis.command,
    readinessChecks: {
      redis: async () => {
        await redis.command.ping();
      },
    },
    close: async () => {
      await summaryQueue.close();
      await pubsub.close();
      await closeRedisClients(redis);
    },
  };
};
