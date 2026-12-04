export type AppErrorCode =
  | "validation_failed"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "upstream_unavailable"
  | "internal";

export abstract class AppError extends Error {
  abstract readonly code: AppErrorCode;
  abstract readonly statusCode: number;

  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationFailed extends AppError {
  readonly code = "validation_failed";
  readonly statusCode = 400;
}

export class Unauthorized extends AppError {
  readonly code = "unauthorized";
  readonly statusCode = 401;
}

export class Forbidden extends AppError {
  readonly code = "forbidden";
  readonly statusCode = 403;
}

export class NotFound extends AppError {
  readonly code = "not_found";
  readonly statusCode = 404;
}

export class Conflict extends AppError {
  readonly code = "conflict";
  readonly statusCode = 409;
}

export class UpstreamUnavailable extends AppError {
  readonly code = "upstream_unavailable";
  readonly statusCode = 503;
}
