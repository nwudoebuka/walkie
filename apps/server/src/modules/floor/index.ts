import type { FastifyInstance } from "fastify";
import type { AppMetrics } from "@core/metrics";
import { FloorService } from "./application/floor-service";
import type { FloorPolicy } from "./domain/floor";
import type { FloorLockRepository } from "./ports/floor-lock-repository";
import { FloorBroadcaster, type Broadcast } from "./transport/floor-broadcaster";
import { registerFloorRoutes, type FloorRouteDeps } from "./transport/floor-routes";

export { FloorService } from "./application/floor-service";
export { RedisFloorLockRepository } from "./infrastructure/redis-floor-lock-repository";
export type { FloorLockRepository, AcquireResult } from "./ports/floor-lock-repository";
export type { FloorHolder, FloorPolicy, FloorReleaseReason, FloorRequestResult } from "./domain/floor";

export interface FloorModuleDeps {
  readonly repository: FloorLockRepository;
  readonly broadcast: Broadcast;
  readonly metrics: AppMetrics;
  readonly policy: FloorPolicy;
}

export interface FloorModule {
  readonly service: FloorService;
  register(app: FastifyInstance, deps: Omit<FloorRouteDeps, "floor">): void;
}

export function createFloorModule(deps: FloorModuleDeps): FloorModule {
  const service = new FloorService(deps.repository, new FloorBroadcaster(deps.broadcast, deps.metrics), deps.policy);
  return {
    service,
    register: (app, registration) => {
      registerFloorRoutes(app, { ...registration, floor: service });
    },
  };
}
