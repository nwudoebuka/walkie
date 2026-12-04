import type { ServerMessage } from "@walkie/protocol";
import type { AppMetrics } from "@core/metrics";
import type { FloorHolder, FloorReleaseReason } from "../domain/floor";
import type { FloorEvents } from "../ports/floor-events";

export type Broadcast = (channelId: string, message: ServerMessage) => Promise<void>;

export class FloorBroadcaster implements FloorEvents {
  constructor(
    private readonly broadcast: Broadcast,
    private readonly metrics: AppMetrics,
  ) {}

  async taken(channelId: string, holder: FloorHolder): Promise<void> {
    this.metrics.floorGrants.inc();
    await this.broadcast(channelId, {
      type: "floor.taken",
      channelId,
      speaker: holder.user,
      transmissionId: holder.transmissionId,
    });
  }

  async released(channelId: string, holder: FloorHolder, reason: FloorReleaseReason): Promise<void> {
    this.metrics.floorReleases.inc({ reason });
    await this.broadcast(channelId, {
      type: "floor.released",
      channelId,
      speaker: holder.user,
      transmissionId: holder.transmissionId,
      reason,
    });
  }

  denied(): Promise<void> {
    this.metrics.floorDenials.inc();
    return Promise.resolve();
  }
}
