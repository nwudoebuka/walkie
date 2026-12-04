import type { FastifyInstance } from "fastify";
import type { Logger } from "@core/logging";
import type { AppMetrics } from "@core/metrics";
import { TranscriptionService, type TranscriptionLimits } from "./application/transcription-service";
import type { SpeechToText, TransmissionRepository } from "./ports/transcription-ports";
import { TranscriptBroadcaster, type Broadcast } from "./transport/transcript-broadcaster";
import { registerTransmissionRoutes, type TransmissionRouteDeps } from "./transport/transmission-routes";

export { TranscriptionService } from "./application/transcription-service";
export { RedisTransmissionRepository } from "./infrastructure/redis-transmission-repository";
export { OpenAiSpeechToText } from "./infrastructure/openai-speech-to-text";
export type {
  SpeechToText,
  SpeechToTextInput,
  TransmissionRepository,
  TransmissionPage,
} from "./ports/transcription-ports";
export type { Transmission } from "./domain/transmission";
export { encodePcm16Wav } from "./domain/wav";

export interface TranscriptionModuleDeps {
  readonly repository: TransmissionRepository;
  readonly speechToText: SpeechToText;
  readonly broadcast: Broadcast;
  readonly metrics: AppMetrics;
  readonly limits: TranscriptionLimits;
  readonly logger: Logger;
}

export interface TranscriptionModule {
  readonly service: TranscriptionService;
  register(app: FastifyInstance, deps: Omit<TransmissionRouteDeps, "transcription">): void;
}

export function createTranscriptionModule(deps: TranscriptionModuleDeps): TranscriptionModule {
  const service = new TranscriptionService(
    deps.repository,
    deps.speechToText,
    new TranscriptBroadcaster(deps.broadcast, deps.metrics),
    deps.limits,
    (error, context) => {
      deps.logger.error({ err: error, ...context }, "transcription failed");
    },
  );
  return {
    service,
    register: (app, registration) => {
      registerTransmissionRoutes(app, { ...registration, transcription: service });
    },
  };
}
