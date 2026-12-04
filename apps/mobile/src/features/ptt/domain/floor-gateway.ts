import type { PttEvent } from "./ptt-machine";

/** Floor events from the server, already mapped to machine events. */
export type FloorEvent = Extract<
  PttEvent,
  { readonly type: "granted" | "denied" | "floorTaken" | "floorReleased" | "snapshot" | "connectionLost" }
>;

export type Unsubscribe = () => void;

/**
 * Talks to the server about the floor and moves audio. Audio never passes through this interface's callers:
 * the implementation streams the microphone to the server and plays incoming speech itself.
 */
export interface FloorGateway {
  /** Listens for floor events on a channel and plays other people's audio until unsubscribed. */
  attach(channelId: string, onEvent: (event: FloorEvent) => void): Unsubscribe;
  /** Returns false when the request couldn't be sent (offline). */
  requestFloor(channelId: string): boolean;
  releaseFloor(channelId: string): void;
  startStreaming(): Promise<void>;
  stopStreaming(): Promise<void>;
}
