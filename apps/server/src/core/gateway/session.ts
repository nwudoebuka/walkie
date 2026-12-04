import type { ServerMessage, User } from "@walkie/protocol";

export const CloseCode = {
  normal: 1000,
  goingAway: 1001,
  policyViolation: 1008,
  internalError: 1011,
} as const;

/** One authenticated WebSocket connection on this node. */
export interface Session {
  readonly id: string;
  readonly user: User;
  readonly channelId: string | null;
  send(message: ServerMessage): void;
  /** Returns false when the frame was dropped because the listener is too slow. */
  sendAudio(frame: Uint8Array): boolean;
  close(code: number, reason: string): void;
}
