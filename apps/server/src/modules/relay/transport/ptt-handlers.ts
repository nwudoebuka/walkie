import { decodeAudioFrame } from "@walkie/protocol";
import type { Gateway } from "@core/gateway";
import type { AppMetrics } from "@core/metrics";
import type { TransmissionService } from "../application/transmission-service";

export function registerPushToTalkHandlers(
  gateway: Gateway,
  transmissions: TransmissionService,
  metrics: AppMetrics,
): void {
  gateway.on("floor.request", async (session, message) => {
    const result = await transmissions.start(session, message.channelId);
    if (result.granted) {
      session.send({
        type: "floor.granted",
        channelId: message.channelId,
        transmissionId: result.transmissionId,
        maxDurationMs: result.maxDurationMs,
      });
      return;
    }
    session.send({
      type: "floor.denied",
      channelId: message.channelId,
      reason: result.reason,
      speaker: result.speaker,
    });
  });

  gateway.on("floor.release", async (session) => {
    await transmissions.stop(session.id, "released");
  });

  gateway.onAudio(async (session, bytes) => {
    const decoded = decodeAudioFrame(bytes);
    if (!decoded.ok) {
      metrics.relayFramesRejected.inc({ reason: "malformed" });
      return;
    }
    const { header, payload } = decoded.frame;
    await transmissions.receiveFrame(
      session.id,
      { sequence: header.sequence, sampleRate: header.sampleRate, payload },
      bytes,
    );
  });
}
