export interface TransmissionSpeaker {
  readonly id: string;
  readonly name: string;
}

export type TranscriptStatus = "transcribing" | "ready" | "failed";

/** One push-to-talk message and its transcript. The audio itself is never stored. */
export interface Transmission {
  readonly id: string;
  readonly channelId: string;
  readonly speaker: TransmissionSpeaker;
  readonly startedAt: Date;
  readonly durationMs: number;
  readonly status: TranscriptStatus;
  readonly transcript: string | null;
  readonly failureReason: string | null;
}

export interface TransmissionPage {
  readonly items: readonly Transmission[];
  /** Cursor for the next (older) page, or null when there is none. */
  readonly nextBefore: string | null;
}

export type Unsubscribe = () => void;

export interface TranscriptRepository {
  list(channelId: string, before: string | null): Promise<TransmissionPage>;
}

/** Pushes new transmissions and transcript updates for a channel as they happen. */
export interface TranscriptEvents {
  subscribe(channelId: string, onTransmission: (transmission: Transmission) => void): Unsubscribe;
}

/**
 * Merges a live update into pages ordered newest first. Updates replace the existing entry; new ones go on
 * top of the first page. Pages are returned untouched when nothing changed.
 */
export function upsertTransmission(
  pages: readonly TransmissionPage[],
  update: Transmission,
): readonly TransmissionPage[] {
  const pageIndex = pages.findIndex((page) => page.items.some((item) => item.id === update.id));
  if (pageIndex >= 0) {
    return pages.map((page, index) =>
      index === pageIndex ? { ...page, items: page.items.map((item) => (item.id === update.id ? update : item)) } : page,
    );
  }
  const [first, ...rest] = pages;
  if (first === undefined) {
    return [{ items: [update], nextBefore: null }];
  }
  const items = [...first.items, update].sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
  return [{ ...first, items }, ...rest];
}
