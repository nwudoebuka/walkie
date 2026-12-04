import { AudioRecorder } from "react-native-audio-api";
import { AUDIO_SAMPLE_RATE } from "@walkie/protocol";
import { AppError } from "@core/errors/app-error";
import type { Logger } from "@core/logging/logger";
import type { AudioCapture, PcmChunk } from "./audio-ports";
import { floatToPcm16, resampleLinear } from "./pcm";

const CHUNK_MS = 40;
const CHUNK_SAMPLES = (AUDIO_SAMPLE_RATE * CHUNK_MS) / 1000;

/** Captures the mic with react-native-audio-api and delivers 16 kHz mono PCM16, resampling if the device can't. */
export class NativeAudioCapture implements AudioCapture {
  private recorder: AudioRecorder | null = null;

  constructor(private readonly logger: Logger) {}

  async start(onChunk: (chunk: PcmChunk) => void): Promise<void> {
    await this.stop();
    const recorder = new AudioRecorder({ androidInputPreset: "voiceCommunication", iosVoiceProcessing: true });
    recorder.onError((event) => this.logger.warn("microphone error", { message: event.message }));
    const registered = recorder.onAudioReady(
      { sampleRate: AUDIO_SAMPLE_RATE, bufferLength: CHUNK_SAMPLES, channelCount: 1 },
      ({ buffer }) => {
        const mono = resampleLinear(buffer.getChannelData(0), buffer.sampleRate, AUDIO_SAMPLE_RATE);
        onChunk({ samples: floatToPcm16(mono), sampleRate: AUDIO_SAMPLE_RATE });
      },
    );
    if (registered.status === "error") {
      throw new AppError("unknown", `Microphone unavailable: ${registered.message}`);
    }
    const started = await recorder.start();
    if (started.status === "error") {
      recorder.clearOnAudioReady();
      throw new AppError("unknown", `Microphone unavailable: ${started.message}`);
    }
    this.recorder = recorder;
  }

  async stop(): Promise<void> {
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder === null) {
      return;
    }
    recorder.clearOnAudioReady();
    recorder.clearOnError();
    if (recorder.isRecording()) {
      await recorder.stop();
    }
  }
}
