import type { ServerMessage } from "@walkie/protocol";
import type { PresenceUser } from "../domain/presence";
import type { PresenceEvents } from "../ports/presence-events";

export type Broadcast = (channelId: string, message: ServerMessage) => Promise<void>;

export class PresenceBroadcaster implements PresenceEvents {
  constructor(private readonly broadcast: Broadcast) {}

  async membersChanged(channelId: string, users: readonly PresenceUser[]): Promise<void> {
    await this.broadcast(channelId, { type: "presence.update", channelId, users: [...users] });
  }
}
