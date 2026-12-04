import type { TranscriptLine } from "../domain/catch-up";

export interface TranscriptSource {
  /** Transcribed transmissions of a channel since a point in time, oldest first. */
  transcriptsSince(channelId: string, since: Date, limit: number): Promise<TranscriptLine[]>;
}

export interface SummaryInput {
  readonly channelId: string;
  readonly lines: readonly { readonly speaker: string; readonly text: string; readonly at: string }[];
}

export interface SummaryOutput {
  readonly summary: string;
  readonly highlights: readonly string[];
}

/** Produces a catch-up summary. Transcripts are untrusted user content and must be treated as data. */
export interface Summarizer {
  summarize(input: SummaryInput): Promise<SummaryOutput>;
}

/** Runs summaries on a worker and waits for the result. */
export interface SummaryJobs {
  run(input: SummaryInput): Promise<SummaryOutput>;
}
