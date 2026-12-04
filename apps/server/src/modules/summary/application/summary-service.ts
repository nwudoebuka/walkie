import {
  DEFAULT_LOOKBACK_MS,
  MAX_SUMMARY_INPUT_CHARS,
  MAX_TRANSCRIPTS,
  nothingToCatchUpOn,
  selectWithinBudget,
  type CatchUp,
} from "../domain/catch-up";
import type { SummaryJobs, TranscriptSource } from "../ports/summary-ports";

export class SummaryService {
  constructor(
    private readonly transcripts: TranscriptSource,
    private readonly jobs: SummaryJobs,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async catchUp(channelId: string, since: Date | null): Promise<CatchUp> {
    const from = since ?? new Date(this.now().getTime() - DEFAULT_LOOKBACK_MS);
    const all = await this.transcripts.transcriptsSince(channelId, from, MAX_TRANSCRIPTS);
    const lines = selectWithinBudget(all, MAX_SUMMARY_INPUT_CHARS);
    const first = lines[0];
    const last = lines.at(-1);
    if (first === undefined || last === undefined) {
      return nothingToCatchUpOn(channelId);
    }
    const result = await this.jobs.run({
      channelId,
      lines: lines.map((line) => ({ speaker: line.speaker, text: line.text, at: line.at.toISOString() })),
    });
    return {
      channelId,
      summary: result.summary,
      highlights: result.highlights,
      transmissionCount: lines.length,
      from: first.at,
      to: last.at,
    };
  }
}
