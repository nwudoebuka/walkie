import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  channelParamsSchema,
  listTransmissionsQuerySchema,
  transmissionParamsSchema,
  type ListTransmissionsResponse,
  type User,
} from "@walkie/protocol";
import { ValidationFailed } from "@core/errors";
import { parseInput } from "@core/http";
import type { TranscriptionService } from "../application/transcription-service";
import { toTransmissionDto } from "./transmission-dto";

export interface TransmissionRouteDeps {
  readonly transcription: TranscriptionService;
  readonly authenticate: (request: FastifyRequest) => Promise<User>;
  readonly assertChannelExists: (channelId: string) => Promise<void>;
}

export function registerTransmissionRoutes(app: FastifyInstance, deps: TransmissionRouteDeps): void {
  const { transcription } = deps;

  app.get("/v1/channels/:channelId/transmissions", async (request) => {
    await deps.authenticate(request);
    const { channelId } = parseInput(channelParamsSchema, request.params, "params");
    const query = parseInput(listTransmissionsQuerySchema, request.query, "query");
    await deps.assertChannelExists(channelId);
    const page = await transcription.list(
      channelId,
      query.limit,
      query.before === undefined ? null : new Date(query.before),
    );
    const response: ListTransmissionsResponse = {
      transmissions: page.items.map((item) => toTransmissionDto(item)),
      nextBefore: page.nextBefore?.toISOString() ?? null,
    };
    return response;
  });

  app.post("/v1/channels/:channelId/transmissions", async (request, reply) => {
    const user = await deps.authenticate(request);
    const { channelId } = parseInput(channelParamsSchema, request.params, "params");
    await deps.assertChannelExists(channelId);
    if (!Buffer.isBuffer(request.body)) {
      throw new ValidationFailed("Send the clip as the raw request body with Content-Type: audio/wav");
    }
    const transmission = await transcription.ingestUpload({ channelId, speaker: user, wav: request.body });
    return reply.status(202).send({ transmission: toTransmissionDto(transmission) });
  });

  app.get("/v1/channels/:channelId/transmissions/:transmissionId", async (request) => {
    await deps.authenticate(request);
    const { channelId, transmissionId } = parseInput(transmissionParamsSchema, request.params, "params");
    const transmission = await transcription.get(channelId, transmissionId);
    return { transmission: toTransmissionDto(transmission) };
  });
}
