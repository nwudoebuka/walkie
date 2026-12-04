import type { TransmissionDto } from "@walkie/protocol";
import type { Transmission } from "../domain/transmission";

export function toTransmissionDto(transmission: Transmission): TransmissionDto {
  return {
    id: transmission.id,
    channelId: transmission.channelId,
    speaker: transmission.speaker,
    source: transmission.source,
    startedAt: transmission.startedAt.toISOString(),
    endedAt: transmission.endedAt.toISOString(),
    durationMs: transmission.durationMs,
    status: transmission.status,
    transcript: transmission.transcript,
    failureReason: transmission.failureReason,
  };
}
