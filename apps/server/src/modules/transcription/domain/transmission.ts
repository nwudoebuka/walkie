export interface Speaker {
  readonly id: string;
  readonly name: string;
}

export type TransmissionStatus = "transcribing" | "ready" | "failed";
export type TransmissionSource = "live" | "upload";

export interface Transmission {
  readonly id: string;
  readonly channelId: string;
  readonly speaker: Speaker;
  readonly source: TransmissionSource;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly durationMs: number;
  readonly status: TransmissionStatus;
  readonly transcript: string | null;
  readonly failureReason: string | null;
}

const MAX_TRANSCRIPT_CHARS = 5_000;

export function newTransmission(input: Omit<Transmission, "status" | "transcript" | "failureReason">): Transmission {
  return {
    ...input,
    status: "transcribing",
    transcript: null,
    failureReason: null,
  };
}

export function withTranscript(transmission: Transmission, text: string): Transmission {
  return {
    ...transmission,
    status: "ready",
    transcript: text.trim().slice(0, MAX_TRANSCRIPT_CHARS),
    failureReason: null,
  };
}

export function withFailure(transmission: Transmission, reason: string): Transmission {
  return { ...transmission, status: "failed", transcript: null, failureReason: reason };
}
