import { distinctUsers, type PresenceUser } from "../domain/presence";
import type { PresenceEvents } from "../ports/presence-events";
import type { PresenceRepository } from "../ports/presence-repository";

interface PresenceSession {
  readonly id: string;
  readonly user: PresenceUser;
}

export class PresenceService {
  constructor(
    private readonly repository: PresenceRepository,
    private readonly events: PresenceEvents,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  async join(channelId: string, session: PresenceSession): Promise<PresenceUser[]> {
    const joinedAt = this.now();
    await this.repository.add(channelId, { sessionId: session.id, user: session.user, joinedAt }, joinedAt + this.ttlMs);
    return this.publish(channelId);
  }

  async leave(channelId: string, sessionId: string): Promise<void> {
    await this.repository.remove(channelId, sessionId);
    await this.publish(channelId);
  }

  async users(channelId: string): Promise<PresenceUser[]> {
    return distinctUsers(await this.repository.list(channelId, this.now()));
  }

  /** Keeps this node's members alive and announces members that other nodes failed to remove. */
  async heartbeat(channelId: string, localSessionIds: readonly string[]): Promise<void> {
    const now = this.now();
    if (localSessionIds.length > 0) {
      await this.repository.refresh(channelId, localSessionIds, now + this.ttlMs);
    }
    if ((await this.repository.prune(channelId, now)) > 0) {
      await this.publish(channelId);
    }
  }

  private async publish(channelId: string): Promise<PresenceUser[]> {
    const users = await this.users(channelId);
    await this.events.membersChanged(channelId, users);
    return users;
  }
}
