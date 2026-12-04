import type { Gateway } from "@core/gateway";
import type { Logger } from "@core/logging";
import type { AppMetrics } from "@core/metrics";
import { TransmissionService } from "./application/transmission-service";
import type { ClipSink, FloorGate } from "./ports/relay-ports";
import { registerPushToTalkHandlers } from "./transport/ptt-handlers";
import { gatewayFanout, metricsObserver } from "./transport/relay-adapters";

export { TransmissionService } from "./application/transmission-service";
export type { FinishedClip } from "./domain/recording";
export type { ClipSink, FloorGate, StopReason } from "./ports/relay-ports";

export interface RelayModuleDeps {
  readonly gateway: Gateway;
  readonly floor: FloorGate;
  readonly clips: ClipSink;
  readonly metrics: AppMetrics;
  readonly logger: Logger;
}

export interface RelayModule {
  readonly service: TransmissionService;
  register(): void;
}

export function createRelayModule(deps: RelayModuleDeps): RelayModule {
  const service = new TransmissionService(
    deps.floor,
    gatewayFanout(deps.gateway),
    deps.clips,
    metricsObserver(deps.metrics, deps.logger),
  );
  return {
    service,
    register: () => {
      registerPushToTalkHandlers(deps.gateway, service, deps.metrics);
    },
  };
}
