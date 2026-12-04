export interface SpeakerRef {
  readonly id: string;
  readonly name: string;
}

export interface IncomingFrame {
  readonly sequence: number;
  readonly sampleRate: number;
  readonly payload: Uint8Array;
}

type AppendResult = "accepted" | "duplicate" | "sample_rate_mismatch" | "too_long";

export interface FinishedClip {
  readonly transmissionId: string;
  readonly channelId: string;
  readonly speaker: SpeakerRef;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly sampleRate: number;
  readonly pcm: Uint8Array;
}

/** Audio of one live transmission, buffered on the speaker's node until the floor is released. */
export class Recording {
  private readonly chunks: Uint8Array[] = [];
  private byteCount = 0;
  private lastSequence = -1;
  private rate: number | null = null;

  constructor(
    readonly transmissionId: string,
    readonly channelId: string,
    readonly speaker: SpeakerRef,
    readonly startedAt: number,
    private readonly maxBytesPerSecond: (sampleRate: number) => number,
    private readonly maxDurationMs: number,
  ) {}

  get bytes(): number {
    return this.byteCount;
  }

  append(frame: IncomingFrame): AppendResult {
    if (frame.sequence <= this.lastSequence) {
      return "duplicate";
    }
    if (this.rate !== null && frame.sampleRate !== this.rate) {
      return "sample_rate_mismatch";
    }
    const limit = (this.maxBytesPerSecond(frame.sampleRate) * this.maxDurationMs) / 1000;
    if (this.byteCount + frame.payload.byteLength > limit) {
      return "too_long";
    }
    this.rate = frame.sampleRate;
    this.lastSequence = frame.sequence;
    this.chunks.push(frame.payload.slice());
    this.byteCount += frame.payload.byteLength;
    return "accepted";
  }

  finish(endedAt: number): FinishedClip | null {
    if (this.rate === null || this.byteCount === 0) {
      return null;
    }
    const pcm = new Uint8Array(this.byteCount);
    let offset = 0;
    for (const chunk of this.chunks) {
      pcm.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return {
      transmissionId: this.transmissionId,
      channelId: this.channelId,
      speaker: this.speaker,
      startedAt: new Date(this.startedAt),
      endedAt: new Date(endedAt),
      sampleRate: this.rate,
      pcm,
    };
  }
}

export function pcm16BytesPerSecond(sampleRate: number): number {
  return sampleRate * 2;
}

/** Renew well before the lease runs out so one slow round trip does not cost the speaker the floor. */
export function isRenewalDue(lastRenewedAt: number, now: number, leaseMs: number): boolean {
  return now - lastRenewedAt >= leaseMs / 3;
}
