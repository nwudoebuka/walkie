import type { FastifyBaseLogger } from "fastify";
import { pino, type LoggerOptions } from "pino";

export type Logger = FastifyBaseLogger;

const REDACTED_QUERY_PARAMS = ["token", "access_token"];

export function redactUrl(url: string): string {
  const queryStart = url.indexOf("?");
  if (queryStart === -1) {
    return url;
  }
  const params = new URLSearchParams(url.slice(queryStart + 1));
  for (const name of REDACTED_QUERY_PARAMS) {
    if (params.has(name)) {
      params.set(name, "[redacted]");
    }
  }
  return `${url.slice(0, queryStart)}?${params.toString()}`;
}

interface SerializableRequest {
  readonly id: string;
  readonly method: string;
  readonly url: string;
}

function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    redact: {
      paths: [
        "req.headers.authorization",
        "headers.authorization",
        "token",
        "*.token",
        "apiKey",
        "*.apiKey",
        "secret",
        "*.secret",
        "transcript",
        "*.transcript",
        "audio",
        "*.audio",
      ],
      censor: "[redacted]",
    },
    serializers: {
      req: (request: SerializableRequest) => ({
        id: request.id,
        method: request.method,
        url: redactUrl(request.url),
      }),
    },
  };
}

export function createLogger(level: string): Logger {
  return pino(loggerOptions(level));
}
