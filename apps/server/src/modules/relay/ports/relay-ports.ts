import type { FinishedClip, SpeakerRef } from "../domain/recording";

export type StopReason = "released" | "expired" | "max_duration" | "disconnected" | "left" | "shutdown";

export interface FloorLease {
  readonly sessionId: string;
  readonly transmissionId: string;
  readonly user: SpeakerRef;
}

/** The floor-control capability the relay needs. */
export interface FloorGate {
  readonly policy: { readonly leaseMs: number; readonly maxTransmissionMs: number };
  request(
    channelId: string,
    requester: { readonly sessionId: string; readonly user: SpeakerRef },
  ): Promise<{ readonly granted: true; readonly holder: FloorLease } | { readonly granted: false; readonly holder: FloorLease | null }>;
  renew(channelId: string, sessionId: string): Promise<boolean>;
  release(channelId: string, sessionId: string, reason: StopReason): Promise<unknown>;
}

/** Sends a speaker's frames to every listener in the channel, on every node. */
export interface AudioFanout {
  publish(channelId: string, senderSessionId: string, frame: Uint8Array): Promise<void>;
}

/** Receives a finished recording, e.g. to store and transcribe it. */
export interface ClipSink {
  submit(clip: FinishedClip): Promise<void>;
}

export interface RelayObserver {
  frameRejected(reason: string): void;
  frameAccepted(): void;
  transmissionStarted(): void;
  transmissionEnded(): void;
  error(error: unknown, context: Readonly<Record<string, string>>): void;
}
