import type { FastifyInstance, FastifyRequest } from "fastify";
import { channelParamsSchema, type FloorState, type User } from "@walkie/protocol";
import type { Gateway } from "@core/gateway";
import { parseInput } from "@core/http";
import type { FloorService } from "../application/floor-service";

export interface FloorRouteDeps {
  readonly floor: FloorService;
  readonly gateway: Gateway;
  readonly authenticate: (request: FastifyRequest) => Promise<User>;
  readonly assertChannelExists: (channelId: string) => Promise<void>;
}

export function registerFloorRoutes(app: FastifyInstance, deps: FloorRouteDeps): void {
  app.get("/v1/channels/:channelId/floor", async (request) => {
    await deps.authenticate(request);
    const { channelId } = parseInput(channelParamsSchema, request.params, "params");
    await deps.assertChannelExists(channelId);
    const holder = await deps.floor.current(channelId);
    const state: FloorState = {
      channelId,
      speaker: holder?.user ?? null,
      transmissionId: holder?.transmissionId ?? null,
      grantedAt: holder === null ? null : new Date(holder.grantedAt).toISOString(),
    };
    return state;
  });

  deps.gateway.onHeartbeat(async (channelIds) => {
    await deps.floor.reapExpired(channelIds);
  });
}
