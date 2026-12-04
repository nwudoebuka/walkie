import type { RealtimeClient } from "@core/network/realtime-client";
import type { TranscriptEvents, Transmission } from "../domain/transmission";
import { toTransmission } from "./transmission-mapper";

export class RealtimeTranscriptEvents implements TranscriptEvents {
  constructor(private readonly realtime: RealtimeClient) {}

  subscribe(channelId: string, onTransmission: (transmission: Transmission) => void) {
    return this.realtime.onMessage((message) => {
      if (
        (message.type === "transmission.created" ||
          message.type === "transcript.ready" ||
          message.type === "transcript.failed") &&
        message.channelId === channelId
      ) {
        onTransmission(toTransmission(message.transmission));
      }
    });
  }
}
