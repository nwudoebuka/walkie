import type { FastifyInstance } from "fastify";
import type { MetricsRegistry } from "@core/metrics";

export type ReadinessCheck = () => Promise<void>;

interface HealthRouteDeps {
  readonly readinessChecks: Readonly<Record<string, ReadinessCheck>>;
  readonly metrics: MetricsRegistry;
  readonly isShuttingDown: () => boolean;
}

export function registerHealthRoutes(app: FastifyInstance, deps: HealthRouteDeps): void {
  app.get("/healthz", { config: { rateLimit: false } }, () => ({ status: "ok" }));

  app.get("/readyz", { config: { rateLimit: false } }, async (_request, reply) => {
    const results = await Promise.all(
      Object.entries(deps.readinessChecks).map(async ([name, check]) => {
        try {
          await check();
          return [name, "ok"] as const;
        } catch {
          return [name, "failing"] as const;
        }
      }),
    );
    const checks = Object.fromEntries(results);
    const ready = !deps.isShuttingDown() && results.every(([, status]) => status === "ok");
    return reply.status(ready ? 200 : 503).send({ status: ready ? "ready" : "not_ready", checks });
  });

  app.get("/metrics", { config: { rateLimit: false } }, async (_request, reply) =>
    reply.type("text/plain; version=0.0.4").send(deps.metrics.render()),
  );
}
