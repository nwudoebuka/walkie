import type { FastifyInstance, FastifyRequest } from "fastify";
import type { User } from "@walkie/protocol";
import { PresenceService } from "./application/presence-service";
import type { PresenceRepository } from "./ports/presence-repository";
import { PresenceBroadcaster, type Broadcast } from "./transport/presence-broadcaster";
import {
  registerMembershipHandlers,
  registerPresenceRoutes,
  type MembershipDeps,
} from "./transport/membership-handlers";

export { PresenceService } from "./application/presence-service";
export { RedisPresenceRepository } from "./infrastructure/redis-presence-repository";
export type { PresenceRepository } from "./ports/presence-repository";
export type { PresenceMember } from "./domain/presence";
export type { LeaveReason } from "./transport/membership-handlers";

export interface PresenceModuleDeps {
  readonly repository: PresenceRepository;
  readonly broadcast: Broadcast;
  readonly ttlMs: number;
}

export interface PresenceRegistration extends Omit<MembershipDeps, "presence"> {
  readonly authenticate: (request: FastifyRequest) => Promise<User>;
}

export interface PresenceModule {
  readonly service: PresenceService;
  register(app: FastifyInstance, deps: PresenceRegistration): void;
}

export function createPresenceModule(deps: PresenceModuleDeps): PresenceModule {
  const service = new PresenceService(deps.repository, new PresenceBroadcaster(deps.broadcast), deps.ttlMs);
  return {
    service,
    register: (app, registration) => {
      registerMembershipHandlers({ ...registration, presence: service });
      registerPresenceRoutes(app, service, registration.authenticate, registration.assertChannelExists);
    },
  };
}
