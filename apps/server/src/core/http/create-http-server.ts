import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import type { Redis } from "ioredis";
import { AUDIO_FRAME_HEADER_BYTES, AUDIO_FRAME_MAX_PAYLOAD_BYTES } from "@walkie/protocol";
import type { Logger } from "@core/logging";
import { registerErrorHandling } from "./error-handler";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

interface HttpServerOptions {
  readonly logger: Logger;
  readonly corsOrigins: readonly string[];
  readonly trustProxy: boolean;
  readonly rateLimitPerMinute: number;
  readonly rateLimitRedis: Redis | null;
}

export async function createHttpServer(options: HttpServerOptions): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: options.logger,
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    trustProxy: options.trustProxy,
    bodyLimit: MAX_UPLOAD_BYTES,
  });

  registerErrorHandling(app);

  app.addContentTypeParser(
    ["audio/wav", "audio/wave", "audio/x-wav", "application/octet-stream"],
    { parseAs: "buffer" },
    (_request, body, done) => {
      done(null, body);
    },
  );

  if (options.corsOrigins.length > 0) {
    await app.register(cors, {
      origin: options.corsOrigins.includes("*") ? true : [...options.corsOrigins],
    });
  }

  await app.register(rateLimit, {
    max: options.rateLimitPerMinute,
    timeWindow: "1 minute",
    ...(options.rateLimitRedis === null ? {} : { redis: options.rateLimitRedis, nameSpace: "walkie:ratelimit:" }),
  });

  await app.register(websocket, {
    options: { maxPayload: AUDIO_FRAME_HEADER_BYTES + AUDIO_FRAME_MAX_PAYLOAD_BYTES },
    preClose(done) {
      for (const client of this.websocketServer.clients) {
        client.terminate();
      }
      done();
    },
  });

  return app;
}
