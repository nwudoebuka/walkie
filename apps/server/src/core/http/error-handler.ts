import type { FastifyInstance } from "fastify";
import type { ErrorResponse } from "@walkie/protocol";
import { AppError } from "@core/errors";

function statusCodeOf(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const { statusCode } = error;
    return typeof statusCode === "number" ? statusCode : null;
  }
  return null;
}

const CLIENT_ERROR_CODES: Readonly<Record<number, string>> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  413: "payload_too_large",
  415: "unsupported_media_type",
  429: "rate_limited",
};

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      const body: ErrorResponse = {
        error: {
          code: error.code,
          message: error.message,
          requestId: request.id,
          ...(error.details === undefined ? {} : { details: error.details }),
        },
      };
      return reply.status(error.statusCode).send(body);
    }

    const statusCode = statusCodeOf(error);
    if (statusCode !== null && statusCode >= 400 && statusCode < 500) {
      const body: ErrorResponse = {
        error: {
          code: CLIENT_ERROR_CODES[statusCode] ?? "bad_request",
          message: error instanceof Error ? error.message : "Bad request",
          requestId: request.id,
        },
      };
      return reply.status(statusCode).send(body);
    }

    request.log.error({ err: error }, "unhandled error");
    const body: ErrorResponse = {
      error: { code: "internal", message: "Internal server error", requestId: request.id },
    };
    return reply.status(500).send(body);
  });

  app.setNotFoundHandler((request, reply) => {
    const body: ErrorResponse = {
      error: { code: "not_found", message: `Route ${request.method} ${request.url.split("?")[0] ?? ""} not found`, requestId: request.id },
    };
    return reply.status(404).send(body);
  });
}
