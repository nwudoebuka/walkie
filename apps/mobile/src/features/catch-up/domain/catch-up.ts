/** An AI summary of recent traffic on a channel, written by the server from transcripts. */
export interface CatchUp {
  readonly channelId: string;
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly transmissionCount: number;
  readonly from: Date | null;
  readonly to: Date | null;
}

export interface CatchUpRepository {
  /** Summarises traffic since `since`, or the server's default window when null. */
  summarize(channelId: string, since: Date | null): Promise<CatchUp>;
}

export function describeCoverage(catchUp: CatchUp): string {
  if (catchUp.transmissionCount === 0) {
    return "Nothing new to summarise.";
  }
  return catchUp.transmissionCount === 1 ? "Based on 1 message" : `Based on ${catchUp.transmissionCount} messages`;
}
