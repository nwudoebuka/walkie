import type { FastifyInstance } from "fastify";
import { AppError, UpstreamUnavailable } from "@core/errors";
import type { RequestQueue } from "@core/queue";
import { SummaryService } from "./application/summary-service";
import { QueuedSummaryJobs } from "./infrastructure/summary-job-queue";
import type { Summarizer, SummaryInput, SummaryOutput, TranscriptSource } from "./ports/summary-ports";
import { registerCatchUpRoutes, type CatchUpRouteDeps } from "./transport/catch-up-routes";

export { SummaryService } from "./application/summary-service";
export { OpenAiSummarizer } from "./infrastructure/openai-summarizer";
export {
  SUMMARY_QUEUE,
  summaryInputSchema,
  summaryOutputSchema,
} from "./infrastructure/summary-job-queue";
export type { Summarizer, SummaryInput, SummaryOutput, TranscriptSource } from "./ports/summary-ports";

export interface SummaryModuleDeps {
  readonly transcripts: TranscriptSource;
  readonly summarizer: Summarizer;
  readonly queue: RequestQueue<SummaryInput, SummaryOutput>;
}

export interface SummaryModule {
  readonly service: SummaryService;
  register(app: FastifyInstance, deps: Omit<CatchUpRouteDeps, "summaries">): void;
  startWorker(): void;
}

export function createSummaryModule(deps: SummaryModuleDeps): SummaryModule {
  const jobs = new QueuedSummaryJobs(deps.queue);
  const service = new SummaryService(deps.transcripts, {
    run: async (input) => {
      try {
        return await jobs.run(input);
      } catch (error) {
        if (error instanceof AppError) {
          throw error;
        }
        throw new UpstreamUnavailable("Catch-up summary is unavailable right now");
      }
    },
  });
  return {
    service,
    register: (app, registration) => {
      registerCatchUpRoutes(app, { ...registration, summaries: service });
    },
    startWorker: () => {
      deps.queue.serve((input) => deps.summarizer.summarize(input));
    },
  };
}
