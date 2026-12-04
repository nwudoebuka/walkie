import { loadEnv } from "@core/config/env";
import { buildServer } from "@core/di/container";
import { createLogger } from "@core/logging";

const SHUTDOWN_TIMEOUT_MS = 15_000;

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const server = await buildServer(env, logger);

const shutdown = (signal: string): void => {
  logger.info({ signal }, "received shutdown signal");
  const timeout = setTimeout(() => {
    logger.error("graceful shutdown timed out");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  timeout.unref();
  server
    .stop()
    .then(() => {
      process.exit(0);
    })
    .catch((error: unknown) => {
      logger.error({ err: error }, "shutdown failed");
      process.exit(1);
    });
};

process.once("SIGINT", () => {
  shutdown("SIGINT");
});
process.once("SIGTERM", () => {
  shutdown("SIGTERM");
});

try {
  const address = await server.start();
  logger.info({ address, role: env.PROCESS_ROLE }, "walkie server listening");
} catch (error) {
  logger.fatal({ err: error }, "server failed to start");
  process.exit(1);
}
