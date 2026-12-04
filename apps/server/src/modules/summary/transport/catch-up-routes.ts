import type { FastifyInstance, FastifyRequest } from "fastify";
import { catchUpRequestSchema, channelParamsSchema, type CatchUpResponse, type User } from "@walkie/protocol";
import { parseInput } from "@core/http";
import type { AppMetrics } from "@core/metrics";
import type { SummaryService } from "../application/summary-service";

export interface CatchUpRouteDeps {
  readonly summaries: SummaryService;
  readonly authenticate: (request: FastifyRequest) => Promise<User>;
  readonly assertChannelExists: (channelId: string) => Promise<void>;
  readonly metrics: AppMetrics;
}

export function registerCatchUpRoutes(app: FastifyInstance, deps: CatchUpRouteDeps): void {
  app.post("/v1/channels/:channelId/catch-up", async (request) => {
    await deps.authenticate(request);
    const { channelId } = parseInput(channelParamsSchema, request.params, "params");
    const body = parseInput(catchUpRequestSchema, request.body ?? {}, "body");
    await deps.assertChannelExists(channelId);
    try {
      const result = await deps.summaries.catchUp(channelId, body.since === undefined ? null : new Date(body.since));
      deps.metrics.summariesCompleted.inc();
      const response: CatchUpResponse = {
        channelId: result.channelId,
        summary: result.summary,
        highlights: [...result.highlights],
        transmissionCount: result.transmissionCount,
        from: result.from?.toISOString() ?? null,
        to: result.to?.toISOString() ?? null,
      };
      return response;
    } catch (error) {
      deps.metrics.summariesFailed.inc();
      throw error;
    }
  });
}
