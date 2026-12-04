export interface TranscriptLine {
  readonly speaker: string;
  readonly text: string;
  readonly at: Date;
}

export interface CatchUp {
  readonly channelId: string;
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly transmissionCount: number;
  readonly from: Date | null;
  readonly to: Date | null;
}

export const MAX_SUMMARY_INPUT_CHARS = 12_000;
export const DEFAULT_LOOKBACK_MS = 60 * 60 * 1000;
export const MAX_TRANSCRIPTS = 200;

/** Keeps the most recent lines that fit the character budget, returned oldest first. */
export function selectWithinBudget(lines: readonly TranscriptLine[], maxChars: number): TranscriptLine[] {
  const selected: TranscriptLine[] = [];
  let used = 0;
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (line === undefined) {
      continue;
    }
    const cost = line.speaker.length + line.text.length + 32;
    if (used + cost > maxChars) {
      break;
    }
    used += cost;
    selected.push(line);
  }
  return selected.reverse();
}

export function nothingToCatchUpOn(channelId: string): CatchUp {
  return {
    channelId,
    summary: "Nothing was said on this channel in the selected period.",
    highlights: [],
    transmissionCount: 0,
    from: null,
    to: null,
  };
}
