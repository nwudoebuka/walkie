import type { FastifyInstance } from "fastify";
import { ChannelService } from "./application/channel-service";
import type { ChannelRepository } from "./ports/channel-repository";
import { registerChannelRoutes, type ChannelRouteDeps } from "./transport/channel-routes";

export { ChannelService } from "./application/channel-service";
export { RedisChannelRepository } from "./infrastructure/redis-channel-repository";
export type { ChannelRepository } from "./ports/channel-repository";
export type { Channel } from "./domain/channel";
export { canDeleteChannel } from "./domain/channel";
export type { ChannelLiveState } from "./transport/channel-dto";

export interface ChannelsModule {
  readonly service: ChannelService;
  register(app: FastifyInstance, deps: Omit<ChannelRouteDeps, "channels">): void;
}

export function createChannelsModule(repository: ChannelRepository): ChannelsModule {
  const service = new ChannelService(repository);
  return {
    service,
    register: (app, deps) => {
      registerChannelRoutes(app, { ...deps, channels: service });
    },
  };
}
