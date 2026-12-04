import type { FloorHolder, FloorPolicy, FloorReleaseReason, FloorRequestResult, FloorUser } from "../domain/floor";
import type { FloorEvents } from "../ports/floor-events";
import type { FloorLockRepository } from "../ports/floor-lock-repository";

interface FloorRequester {
  readonly sessionId: string;
  readonly user: FloorUser;
}

export class FloorService {
  constructor(
    private readonly locks: FloorLockRepository,
    private readonly events: FloorEvents,
    readonly policy: FloorPolicy,
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  async request(channelId: string, requester: FloorRequester): Promise<FloorRequestResult> {
    const holder: FloorHolder = {
      sessionId: requester.sessionId,
      user: requester.user,
      transmissionId: this.newId(),
      grantedAt: this.now(),
    };
    const result = await this.locks.tryAcquire(channelId, holder, this.policy.leaseMs);
    if (!result.acquired) {
      if (result.holder?.sessionId === requester.sessionId) {
        return { granted: true, holder: result.holder };
      }
      await this.events.denied(channelId, result.holder);
      return { granted: false, holder: result.holder };
    }
    if (result.previous !== null) {
      await this.events.released(channelId, result.previous, "expired");
    }
    await this.events.taken(channelId, holder);
    return { granted: true, holder };
  }

  async renew(channelId: string, sessionId: string): Promise<boolean> {
    return this.locks.renew(channelId, sessionId, this.policy.leaseMs);
  }

  async release(channelId: string, sessionId: string, reason: FloorReleaseReason): Promise<FloorHolder | null> {
    const holder = await this.locks.release(channelId, sessionId);
    if (holder !== null) {
      await this.events.released(channelId, holder, reason);
    }
    return holder;
  }

  async current(channelId: string): Promise<FloorHolder | null> {
    return this.locks.current(channelId);
  }

  /** Announces floors whose holder vanished without releasing, e.g. because its node crashed. */
  async reapExpired(channelIds: readonly string[]): Promise<void> {
    for (const channelId of channelIds) {
      const expired = await this.locks.reapExpired(channelId);
      if (expired !== null) {
        await this.events.released(channelId, expired, "expired");
      }
    }
  }
}
