import type { FastifyInstance } from "fastify";
import type { Env } from "@core/config/env";
import { Gateway } from "@core/gateway";
import { createHttpServer, registerHealthRoutes, type ReadinessCheck } from "@core/http";
import type { Logger } from "@core/logging";
import { createAppMetrics, type AppMetrics } from "@core/metrics";
import { createAuthModule, JoseTokenService } from "@modules/auth";
import { createChannelsModule } from "@modules/channels";
import { createFloorModule } from "@modules/floor";
import { createPresenceModule } from "@modules/presence";
import { createRelayModule, type TransmissionService } from "@modules/relay";
import { createSummaryModule } from "@modules/summary";
import { createTranscriptionModule } from "@modules/transcription";
import { createProductionAdapters, type AdapterFactory } from "./adapters";

const MIN_CLIP_MS = 200;
const STARTUP_CHECK_TIMEOUT_MS = 5_000;

async function assertDependenciesReachable(checks: Readonly<Record<string, ReadinessCheck>>): Promise<void> {
  for (const [name, check] of Object.entries(checks)) {
    try {
      await Promise.race([
        check(),
        new Promise((_resolve, reject) => {
          setTimeout(() => {
            reject(new Error("timed out"));
          }, STARTUP_CHECK_TIMEOUT_MS).unref();
        }),
      ]);
    } catch {
      throw new Error(`Dependency "${name}" is not reachable. Is it running? See apps/server/README.md.`);
    }
  }
}

export interface Server {
  readonly app: FastifyInstance;
  readonly gateway: Gateway;
  readonly metrics: AppMetrics;
  readonly transmissions: TransmissionService;
  start(): Promise<string>;
  stop(): Promise<void>;
}

export async function buildServer(
  env: Env,
  logger: Logger,
  adapterFactory: AdapterFactory = createProductionAdapters,
): Promise<Server> {
  const adapters = adapterFactory(env, logger);
  const metrics = createAppMetrics();
  let shuttingDown = false;

  const app = await createHttpServer({
    logger,
    corsOrigins: env.CORS_ORIGINS,
    trustProxy: env.TRUST_PROXY,
    rateLimitPerMinute: env.HTTP_RATE_LIMIT_PER_MINUTE,
    rateLimitRedis: adapters.rateLimitRedis,
  });

  const auth = createAuthModule(new JoseTokenService(env.JWT_SECRET, env.JWT_TTL_SECONDS));
  const gateway = new Gateway({
    path: "/v1/ws",
    heartbeatIntervalMs: env.HEARTBEAT_INTERVAL_MS,
    authenticate: (token) => auth.service.authenticate(token),
    pubsub: adapters.pubsub,
    logger,
    metrics,
  });
  const broadcast = gateway.hub.broadcast.bind(gateway.hub);

  const channels = createChannelsModule(adapters.channels);
  const assertChannelExists = (channelId: string): Promise<void> => channels.service.assertExists(channelId);
  const channelExists = (channelId: string): Promise<boolean> => channels.service.exists(channelId);

  const floor = createFloorModule({
    repository: adapters.floorLocks,
    broadcast,
    metrics,
    policy: { leaseMs: env.FLOOR_LEASE_MS, maxTransmissionMs: env.MAX_TRANSMISSION_MS },
  });
  const presence = createPresenceModule({
    repository: adapters.presence,
    broadcast,
    ttlMs: env.HEARTBEAT_INTERVAL_MS * 3,
  });
  const transcription = createTranscriptionModule({
    repository: adapters.transmissions,
    speechToText: adapters.speechToText,
    broadcast,
    metrics,
    logger,
    limits: {
      minClipMs: MIN_CLIP_MS,
      maxClipMs: env.MAX_TRANSMISSION_MS,
      maxConcurrent: env.TRANSCRIPTION_CONCURRENCY,
      maxWaiting: env.TRANSCRIPTION_CONCURRENCY * 10,
    },
  });
  const relay = createRelayModule({
    gateway,
    floor: floor.service,
    clips: {
      submit: async (clip) => {
        if (await channelExists(clip.channelId)) {
          await transcription.service.ingestLiveClip(clip);
        }
      },
    },
    metrics,
    logger,
  });
  const summary = createSummaryModule({
    transcripts: {
      transcriptsSince: async (channelId, since, limit) =>
        (await transcription.service.transcriptsSince(channelId, since, limit)).map((transmission) => ({
          speaker: transmission.speaker.name,
          text: transmission.transcript ?? "",
          at: transmission.startedAt,
        })),
    },
    summarizer: adapters.summarizer,
    queue: adapters.summaryQueue,
  });

  registerHealthRoutes(app, {
    readinessChecks: adapters.readinessChecks,
    metrics: metrics.registry,
    isShuttingDown: () => shuttingDown,
  });
  const servesApi = env.PROCESS_ROLE !== "worker";
  const runsWorkers = env.PROCESS_ROLE !== "api";

  if (servesApi) {
    auth.register(app);
    channels.register(app, {
      authenticate: auth.authenticateRequest,
      liveState: async (channelId) => ({
        onlineCount: (await presence.service.users(channelId)).length,
        speaker: (await floor.service.current(channelId))?.user ?? null,
      }),
      afterDelete: async (channelId) => {
        await broadcast(channelId, { type: "channel.deleted", channelId });
        await transcription.service.deleteHistory(channelId);
      },
    });
    presence.register(app, {
      gateway,
      authenticate: auth.authenticateRequest,
      assertChannelExists,
      channelExists,
      currentSpeaker: async (channelId) => (await floor.service.current(channelId))?.user ?? null,
      beforeLeave: async (session, reason) => {
        await relay.service.stop(session.id, reason);
      },
    });
    floor.register(app, { gateway, authenticate: auth.authenticateRequest, assertChannelExists });
    relay.register();
    transcription.register(app, { authenticate: auth.authenticateRequest, assertChannelExists });
    summary.register(app, { authenticate: auth.authenticateRequest, assertChannelExists, metrics });
    gateway.register(app);
  }

  if (runsWorkers) {
    summary.startWorker();
  }

  return {
    app,
    gateway,
    metrics,
    transmissions: relay.service,
    start: async () => {
      await assertDependenciesReachable(adapters.readinessChecks);
      if (servesApi) {
        await channels.service.ensureDefaults(env.DEFAULT_CHANNELS);
      }
      return app.listen({ port: env.PORT, host: env.HOST });
    },
    stop: async () => {
      if (shuttingDown) {
        return;
      }
      shuttingDown = true;
      logger.info("shutting down");
      await relay.service.stopAll("shutdown");
      await gateway.shutdown();
      await transcription.service.drain();
      await app.close();
      await adapters.close();
    },
  };
}
