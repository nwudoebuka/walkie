import type { TransmissionDto } from "@walkie/protocol";
import type { Transmission } from "../domain/transmission";

export function toTransmission(dto: TransmissionDto): Transmission {
  return {
    id: dto.id,
    channelId: dto.channelId,
    speaker: dto.speaker,
    startedAt: new Date(dto.startedAt),
    durationMs: dto.durationMs,
    status: dto.status,
    transcript: dto.transcript,
    failureReason: dto.failureReason,
  };
}
