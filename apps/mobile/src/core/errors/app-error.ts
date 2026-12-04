export type AppErrorKind =
  | "network"
  | "timeout"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "validation"
  | "rate_limited"
  | "server"
  | "unknown";

/** The only error type the UI ever sees. Raw network and native errors are mapped to it first. */
export class AppError extends Error {
  constructor(
    readonly kind: AppErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

const KIND_BY_STATUS: Readonly<Record<number, AppErrorKind>> = {
  400: "validation",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "validation",
  415: "validation",
  422: "validation",
  429: "rate_limited",
};

export function errorKindForStatus(status: number): AppErrorKind {
  return KIND_BY_STATUS[status] ?? (status >= 500 ? "server" : "unknown");
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  return new AppError("unknown", "Something went wrong.");
}

const USER_MESSAGES: Readonly<Record<AppErrorKind, string>> = {
  network: "Can't reach the server. Check your connection.",
  timeout: "The server took too long to answer. Try again.",
  unauthorized: "Your session has ended. Sign in again.",
  forbidden: "You don't have permission to do that.",
  not_found: "That doesn't exist any more.",
  conflict: "Someone else got there first. Try again.",
  validation: "That doesn't look right. Check what you entered.",
  rate_limited: "Slow down a little and try again in a moment.",
  server: "The server had a problem. Try again shortly.",
  unknown: "Something went wrong. Try again.",
};

/** A short sentence safe to show to the user for any error. */
export function userMessage(error: unknown): string {
  const appError = toAppError(error);
  return appError.kind === "validation" && appError.message.length > 0
    ? appError.message
    : USER_MESSAGES[appError.kind];
}
