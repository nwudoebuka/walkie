import type { Transmission } from "../domain/transmission";

export interface TransmissionPage {
  readonly items: Transmission[];
  readonly nextBefore: Date | null;
}

export interface TransmissionRepository {
  save(transmission: Transmission): Promise<void>;
  get(channelId: string, id: string): Promise<Transmission | null>;
  /** Newest first, strictly older than `before` when given. */
  list(channelId: string, limit: number, before: Date | null): Promise<TransmissionPage>;
  /** Oldest first, started at or after `since`. */
  listSince(channelId: string, since: Date, limit: number): Promise<Transmission[]>;
  deleteChannel(channelId: string): Promise<void>;
}

export interface SpeechToTextInput {
  readonly audio: Uint8Array;
  readonly mimeType: "audio/wav";
  readonly durationMs: number;
}

/** Turns speech into text. Implementations apply their own timeout and throw on failure. */
export interface SpeechToText {
  transcribe(input: SpeechToTextInput): Promise<{ readonly text: string }>;
}

export interface TranscriptEvents {
  created(transmission: Transmission): Promise<void>;
  ready(transmission: Transmission): Promise<void>;
  failed(transmission: Transmission): Promise<void>;
}
