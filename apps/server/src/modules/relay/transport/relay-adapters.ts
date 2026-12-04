import type { Gateway } from "@core/gateway";
import type { Logger } from "@core/logging";
import type { AppMetrics } from "@core/metrics";
import type { AudioFanout, RelayObserver } from "../ports/relay-ports";

export function gatewayFanout(gateway: Gateway): AudioFanout {
  return {
    publish: (channelId, senderSessionId, frame) => gateway.hub.broadcastAudio(channelId, senderSessionId, frame),
  };
}

export function metricsObserver(metrics: AppMetrics, logger: Logger): RelayObserver {
  return {
    frameRejected: (reason) => {
      metrics.relayFramesRejected.inc({ reason });
    },
    frameAccepted: () => {
      metrics.relayFramesIn.inc();
    },
    transmissionStarted: () => {
      metrics.activeTransmissions.inc();
    },
    transmissionEnded: () => {
      metrics.activeTransmissions.dec();
    },
    error: (error, context) => {
      logger.error({ err: error, ...context }, "transmission error");
    },
  };
}
