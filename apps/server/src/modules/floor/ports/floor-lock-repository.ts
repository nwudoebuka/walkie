import type { FloorHolder } from "../domain/floor";

export type AcquireResult =
  | { readonly acquired: true; readonly previous: FloorHolder | null }
  | { readonly acquired: false; readonly holder: FloorHolder | null };

/**
 * The floor lease for each channel. Implementations must make every operation atomic,
 * because several nodes race for the same channel.
 */
export interface FloorLockRepository {
  /** Takes the floor if it is free. `previous` is a holder whose lease expired without an announced release. */
  tryAcquire(channelId: string, holder: FloorHolder, leaseMs: number): Promise<AcquireResult>;
  /** Extends the lease only if `sessionId` still holds it. */
  renew(channelId: string, sessionId: string, leaseMs: number): Promise<boolean>;
  /** Compare-and-delete: releases only if `sessionId` holds (or last held) the floor. */
  release(channelId: string, sessionId: string): Promise<FloorHolder | null>;
  current(channelId: string): Promise<FloorHolder | null>;
  /** Returns the holder of an expired lease exactly once across all nodes, so its release is announced once. */
  reapExpired(channelId: string): Promise<FloorHolder | null>;
}
