import { z } from "zod";
import type { RequestQueue } from "@core/queue";
import type { SummaryInput, SummaryJobs, SummaryOutput } from "../ports/summary-ports";
import { summaryOutputSchema } from "./openai-summarizer";

export const SUMMARY_QUEUE = "walkie-summary";
const SUMMARY_TIMEOUT_MS = 45_000;

export const summaryInputSchema = z.object({
  channelId: z.string(),
  lines: z.array(z.object({ speaker: z.string(), text: z.string(), at: z.string() })),
});

export { summaryOutputSchema };

export class QueuedSummaryJobs implements SummaryJobs {
  constructor(private readonly queue: RequestQueue<SummaryInput, SummaryOutput>) {}

  async run(input: SummaryInput): Promise<SummaryOutput> {
    return this.queue.request(input, SUMMARY_TIMEOUT_MS);
  }
}
