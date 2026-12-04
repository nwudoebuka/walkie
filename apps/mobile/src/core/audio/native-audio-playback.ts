import { AudioContext } from "react-native-audio-api";
import type { Logger } from "@core/logging/logger";
import type { AudioPlayback, PcmChunk } from "./audio-ports";
import { pcm16ToFloat } from "./pcm";

/** How far ahead of "now" the first chunk of a transmission is scheduled; absorbs network jitter. */
const JITTER_BUFFER_SECONDS = 0.12;
/** If playback falls this far behind real time, skip ahead instead of drifting further. */
const MAX_LAG_SECONDS = 0.6;

/** Schedules each incoming chunk back to back on a Web Audio clock. */
export class NativeAudioPlayback implements AudioPlayback {
  private context: AudioContext | null = null;
  private nextStartTime = 0;

  constructor(private readonly logger: Logger) {}

  begin(): void {
    this.nextStartTime = 0;
  }

  enqueue(chunk: PcmChunk): void {
    try {
      const context = this.ensureContext();
      const buffer = context.createBuffer(1, chunk.samples.length, chunk.sampleRate);
      buffer.copyToChannel(pcm16ToFloat(chunk.samples), 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);

      const now = context.currentTime;
      if (this.nextStartTime < now || this.nextStartTime - now > MAX_LAG_SECONDS + JITTER_BUFFER_SECONDS) {
        this.nextStartTime = now + JITTER_BUFFER_SECONDS;
      }
      source.start(this.nextStartTime);
      this.nextStartTime += buffer.duration;
    } catch (error) {
      this.logger.warn("could not play an audio chunk", { error });
    }
  }

  end(): void {
    this.nextStartTime = 0;
  }

  private ensureContext(): AudioContext {
    if (this.context === null) {
      this.context = new AudioContext();
    }
    if (this.context.state === "suspended") {
      void this.context.resume();
    }
    return this.context;
  }
}
