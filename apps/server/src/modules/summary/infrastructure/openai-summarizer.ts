import { z } from "zod";
import type { OpenAiClient } from "@core/ai";
import { UpstreamUnavailable } from "@core/errors";
import type { Summarizer, SummaryInput, SummaryOutput } from "../ports/summary-ports";
import { CATCH_UP_PROMPT } from "./prompts/catch-up.v1";

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
});

export const summaryOutputSchema = z.object({
  summary: z.string().min(1).max(2_000),
  highlights: z.array(z.string().min(1).max(300)).max(5),
});

export class OpenAiSummarizer implements Summarizer {
  constructor(
    private readonly client: OpenAiClient,
    private readonly model: string,
  ) {}

  async summarize(input: SummaryInput): Promise<SummaryOutput> {
    const response = await this.client.postJson("/chat/completions", {
      model: this.model,
      temperature: 0.2,
      max_tokens: 600,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: CATCH_UP_PROMPT.system },
        { role: "user", content: CATCH_UP_PROMPT.user(input.channelId, JSON.stringify(input.lines)) },
      ],
    });
    const content = completionSchema.parse(response).choices[0]?.message.content ?? null;
    if (content === null) {
      throw new UpstreamUnavailable("The AI provider returned an empty summary");
    }
    try {
      return summaryOutputSchema.parse(JSON.parse(content));
    } catch {
      throw new UpstreamUnavailable("The AI provider returned a summary in an unexpected format", {
        promptVersion: CATCH_UP_PROMPT.version,
      });
    }
  }
}
