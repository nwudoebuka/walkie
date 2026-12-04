import type { PresenceMember } from "../domain/presence";

/**
 * Channel membership shared by all nodes. Each entry has an expiry so members of a crashed node
 * disappear on their own once nobody refreshes them.
 */
export interface PresenceRepository {
  add(channelId: string, member: PresenceMember, expiresAt: number): Promise<void>;
  remove(channelId: string, sessionId: string): Promise<void>;
  refresh(channelId: string, sessionIds: readonly string[], expiresAt: number): Promise<void>;
  list(channelId: string, now: number): Promise<PresenceMember[]>;
  /** Removes expired members and returns how many were removed. */
  prune(channelId: string, now: number): Promise<number>;
}
