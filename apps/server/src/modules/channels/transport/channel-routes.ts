import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  channelParamsSchema,
  createChannelRequestSchema,
  type ListChannelsResponse,
  type User,
} from "@walkie/protocol";
import { parseInput } from "@core/http";
import type { ChannelService } from "../application/channel-service";
import { toChannelDto, toChannelSummary, type ChannelLiveState } from "./channel-dto";

export interface ChannelRouteDeps {
  readonly channels: ChannelService;
  readonly authenticate: (request: FastifyRequest) => Promise<User>;
  readonly liveState: (channelId: string) => Promise<ChannelLiveState>;
  /** Runs after a channel is deleted, e.g. to tell its members and remove its history. */
  readonly afterDelete: (channelId: string) => Promise<void>;
}

export function registerChannelRoutes(app: FastifyInstance, deps: ChannelRouteDeps): void {
  app.get("/v1/channels", async (request) => {
    await deps.authenticate(request);
    const channels = await deps.channels.list();
    const response: ListChannelsResponse = {
      channels: await Promise.all(
        channels.map(async (channel) => toChannelSummary(channel, await deps.liveState(channel.id))),
      ),
    };
    return response;
  });

  app.post("/v1/channels", async (request, reply) => {
    const user = await deps.authenticate(request);
    const body = parseInput(createChannelRequestSchema, request.body, "body");
    const channel = await deps.channels.create(
      { name: body.name, description: body.description ?? null },
      user,
    );
    return reply.status(201).send({ channel: toChannelDto(channel) });
  });

  app.get("/v1/channels/:channelId", async (request) => {
    await deps.authenticate(request);
    const { channelId } = parseInput(channelParamsSchema, request.params, "params");
    const channel = await deps.channels.get(channelId);
    return { channel: toChannelSummary(channel, await deps.liveState(channel.id)) };
  });

  app.delete("/v1/channels/:channelId", async (request, reply) => {
    const user = await deps.authenticate(request);
    const { channelId } = parseInput(channelParamsSchema, request.params, "params");
    await deps.channels.delete(channelId, user);
    await deps.afterDelete(channelId);
    return reply.status(204).send();
  });
}
