import { authRepositoryToken, currentToken, HttpAuthRepository, secureSessionStorage, sessionStore } from "@features/auth";
import { catchUpRepositoryToken, HttpCatchUpRepository } from "@features/catch-up";
import {
  channelEventsToken,
  channelRepositoryToken,
  HttpChannelRepository,
  RealtimeChannelEvents,
} from "@features/channels";
import { presenceGatewayToken, RealtimePresenceGateway } from "@features/presence";
import { floorGatewayToken, RealtimeFloorGateway } from "@features/ptt";
import {
  HttpTranscriptRepository,
  RealtimeTranscriptEvents,
  transcriptEventsToken,
  transcriptRepositoryToken,
} from "@features/transcripts";
import { NativeAudioCapture } from "@core/audio/native-audio-capture";
import { NativeAudioPlayback } from "@core/audio/native-audio-playback";
import { NativeMicrophonePermission } from "@core/audio/native-microphone-permission";
import { config } from "@core/config/env";
import { Container } from "@core/di/container";
import {
  audioCaptureToken,
  audioPlaybackToken,
  httpClientToken,
  microphonePermissionToken,
  realtimeClientToken,
} from "@core/di/core-tokens";
import { logger } from "@core/logging/logger";
import { createHttpClient } from "@core/network/http-client";
import { createRealtimeClient } from "@core/network/realtime-client";

/** Drops a session the server no longer accepts, so the app returns to sign-in. */
export function endSession(): void {
  sessionStore.getState().signedOut();
  secureSessionStorage.clear().catch((error: unknown) => logger.warn("could not clear the stored session", { error }));
}

/** The composition root: the only place that builds concrete implementations. */
export function createContainer(): Container {
  const http = createHttpClient({
    baseUrl: config.apiUrl,
    getToken: currentToken,
    onUnauthorized: () => endSession(),
  });

  const realtime = createRealtimeClient({ url: config.wsUrl, logger });
  const capture = new NativeAudioCapture(logger);
  const playback = new NativeAudioPlayback(logger);

  return new Container()
    .bind(httpClientToken, http)
    .bind(realtimeClientToken, realtime)
    .bind(audioCaptureToken, capture)
    .bind(audioPlaybackToken, playback)
    .bind(microphonePermissionToken, new NativeMicrophonePermission())
    .bind(authRepositoryToken, new HttpAuthRepository(http, secureSessionStorage, logger))
    .bind(channelRepositoryToken, new HttpChannelRepository(http))
    .bind(channelEventsToken, new RealtimeChannelEvents(realtime))
    .bind(presenceGatewayToken, new RealtimePresenceGateway(realtime))
    .bind(floorGatewayToken, new RealtimeFloorGateway(realtime, capture, playback, logger))
    .bind(transcriptRepositoryToken, new HttpTranscriptRepository(http))
    .bind(transcriptEventsToken, new RealtimeTranscriptEvents(realtime))
    .bind(catchUpRepositoryToken, new HttpCatchUpRepository(http));
}
