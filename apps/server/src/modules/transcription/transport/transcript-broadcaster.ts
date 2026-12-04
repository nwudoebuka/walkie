import type { ServerMessage } from "@walkie/protocol";
import type { AppMetrics } from "@core/metrics";
import type { Transmission } from "../domain/transmission";
import type { TranscriptEvents } from "../ports/transcription-ports";
import { toTransmissionDto } from "./transmission-dto";

export type Broadcast = (channelId: string, message: ServerMessage) => Promise<void>;

export class TranscriptBroadcaster implements TranscriptEvents {
  constructor(
    private readonly broadcast: Broadcast,
    private readonly metrics: AppMetrics,
    private readonly now: () => number = Date.now,
  ) {}

  async created(transmission: Transmission): Promise<void> {
    await this.broadcast(transmission.channelId, {
      type: "transmission.created",
      channelId: transmission.channelId,
      transmission: toTransmissionDto(transmission),
    });
  }

  async ready(transmission: Transmission): Promise<void> {
    this.metrics.transcriptionsCompleted.inc();
    this.metrics.transcriptionLatencyMsTotal.inc({}, Math.max(0, this.now() - transmission.endedAt.getTime()));
    await this.broadcast(transmission.channelId, {
      type: "transcript.ready",
      channelId: transmission.channelId,
      transmission: toTransmissionDto(transmission),
    });
  }

  async failed(transmission: Transmission): Promise<void> {
    this.metrics.transcriptionsFailed.inc();
    await this.broadcast(transmission.channelId, {
      type: "transcript.failed",
      channelId: transmission.channelId,
      transmission: toTransmissionDto(transmission),
    });
  }
}
