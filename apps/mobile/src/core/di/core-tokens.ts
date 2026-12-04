import type { AudioCapture, AudioPlayback, MicrophonePermission } from "@core/audio/audio-ports";
import type { HttpClient } from "@core/network/http-client";
import type { RealtimeClient } from "@core/network/realtime-client";
import { createToken } from "./container";

export const httpClientToken = createToken<HttpClient>("HttpClient");
export const realtimeClientToken = createToken<RealtimeClient>("RealtimeClient");
export const audioCaptureToken = createToken<AudioCapture>("AudioCapture");
export const audioPlaybackToken = createToken<AudioPlayback>("AudioPlayback");
export const microphonePermissionToken = createToken<MicrophonePermission>("MicrophonePermission");
