import type { PresenceUser } from "../domain/presence";

export interface PresenceEvents {
  membersChanged(channelId: string, users: readonly PresenceUser[]): Promise<void>;
}
