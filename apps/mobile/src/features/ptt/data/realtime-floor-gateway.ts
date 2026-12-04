import { AudioCodec, decodeAudioFrame, encodeAudioFrame, type ServerMessage } from "@walkie/protocol";
import type { AudioCapture, AudioPlayback } from "@core/audio/audio-ports";
import { littleEndianBytesToPcm16, pcm16ToLittleEndianBytes } from "@core/audio/pcm";
import type { Logger } from "@core/logging/logger";
import type { RealtimeClient } from "@core/network/realtime-client";
import type { FloorEvent, FloorGateway } from "../domain/floor-gateway";

export function toFloorEvent(message: ServerMessage, channelId: string): FloorEvent | null {
  if (!("channelId" in message) || message.channelId !== channelId) {
    return null;
  }
  switch (message.type) {
    case "floor.granted":
      return { type: "granted", transmissionId: message.transmissionId, maxDurationMs: message.maxDurationMs };
    case "floor.denied":
      return { type: "denied", reason: message.reason, speaker: message.speaker };
    case "floor.taken":
      return { type: "floorTaken", speaker: message.speaker };
    case "floor.released":
      return { type: "floorReleased", speakerId: message.speaker.id };
    case "channel.joined":
      return { type: "snapshot", speaker: message.speaker };
    default:
      return null;
  }
}

export class RealtimeFloorGateway implements FloorGateway {
  private sequence = 0;
  private streamStartedAt = 0;

  constructor(
    private readonly realtime: RealtimeClient,
    private readonly capture: AudioCapture,
    private readonly playback: AudioPlayback,
    private readonly logger: Logger,
    private readonly now: () => number = Date.now,
  ) {}

  attach(channelId: string, onEvent: (event: FloorEvent) => void) {
    const stopMessages = this.realtime.onMessage((message) => {
      const event = toFloorEvent(message, channelId);
      if (event === null) {
        return;
      }
      if (event.type === "floorTaken") {
        this.playback.begin();
      } else if (event.type === "floorReleased") {
        this.playback.end();
      }
      onEvent(event);
    });
    const stopStatus = this.realtime.onStatus((status) => {
      if (status !== "open") {
        this.playback.end();
        onEvent({ type: "connectionLost" });
      }
    });
    const stopAudio = this.realtime.onAudio((bytes) => this.play(bytes));
    return () => {
      stopMessages();
      stopStatus();
      stopAudio();
      this.playback.end();
    };
  }

  requestFloor(channelId: string): boolean {
    return this.realtime.send({ type: "floor.request", channelId });
  }

  releaseFloor(channelId: string): void {
    this.realtime.send({ type: "floor.release", channelId });
  }

  async startStreaming(): Promise<void> {
    this.sequence = 0;
    this.streamStartedAt = this.now();
    await this.capture.start(({ samples, sampleRate }) => {
      const frame = encodeAudioFrame(
        {
          codec: AudioCodec.pcm16,
          sampleRate,
          sequence: this.sequence,
          timestampMs: this.now() - this.streamStartedAt,
        },
        pcm16ToLittleEndianBytes(samples),
      );
      this.sequence += 1;
      this.realtime.sendBinary(frame);
    });
  }

  async stopStreaming(): Promise<void> {
    await this.capture.stop();
  }

  private play(bytes: Uint8Array): void {
    const decoded = decodeAudioFrame(bytes);
    if (!decoded.ok) {
      this.logger.debug("dropped an invalid audio frame", { reason: decoded.reason });
      return;
    }
    const { header, payload } = decoded.frame;
    this.playback.enqueue({ samples: littleEndianBytesToPcm16(payload), sampleRate: header.sampleRate });
  }
}
