type LogContext = Readonly<Record<string, unknown>>;

/** Structured app logger. Never pass tokens, audio or personal data in the context. */
export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}

function describe(context: LogContext | undefined): LogContext | undefined {
  if (context === undefined) {
    return undefined;
  }
  return Object.fromEntries(
    Object.entries(context).map(([key, value]) =>
      value instanceof Error ? [key, { name: value.name, message: value.message }] : [key, value],
    ),
  );
}

/* eslint-disable no-console -- this is the one sink every log line goes through */
export const logger: Logger = {
  debug: (message, context) => {
    if (__DEV__) {
      console.debug(`[walkie] ${message}`, describe(context) ?? "");
    }
  },
  info: (message, context) => {
    if (__DEV__) {
      console.info(`[walkie] ${message}`, describe(context) ?? "");
    }
  },
  warn: (message, context) => {
    console.warn(`[walkie] ${message}`, describe(context) ?? "");
  },
  error: (message, context) => {
    console.error(`[walkie] ${message}`, describe(context) ?? "");
  },
};
/* eslint-enable no-console */
