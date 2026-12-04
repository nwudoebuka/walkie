import { RealtimeFloorGateway } from "@features/ptt";
import { FakeAudioCapture, FakeAudioPlayback } from "./fake-audio";
import { FakeRealtimeClient } from "./fake-realtime-client";
import { silentLogger } from "./silent-logger";

/** Test composition root for push-to-talk: the real gateway on top of fake transport and audio. */
export function createPttTestRig() {
  const realtime = new FakeRealtimeClient();
  const capture = new FakeAudioCapture();
  const playback = new FakeAudioPlayback();
  const gateway = new RealtimeFloorGateway(realtime, capture, playback, silentLogger);
  return { realtime, capture, playback, gateway };
}
