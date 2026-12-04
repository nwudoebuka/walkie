/**
 * Binary audio frame, sent over the WebSocket as a binary message.
 *
 * Layout (little-endian), 12-byte header then payload:
 * | offset | size | field                                         |
 * | 0      | 1    | version (1)                                   |
 * | 1      | 1    | codec (1 = PCM signed 16-bit, mono)           |
 * | 2      | 2    | sampleRate in Hz                              |
 * | 4      | 4    | sequence number, starts at 0 per transmission |
 * | 8      | 4    | timestamp in ms since the transmission began  |
 * | 12     | n    | payload                                       |
 */
export const AUDIO_FRAME_VERSION = 1;
export const AUDIO_FRAME_HEADER_BYTES = 12;
export const AUDIO_FRAME_MAX_PAYLOAD_BYTES = 32 * 1024;
export const AUDIO_SAMPLE_RATE = 16_000;
export const AUDIO_CHANNELS = 1;
export const AUDIO_BITS_PER_SAMPLE = 16;
export const SUPPORTED_SAMPLE_RATES: readonly number[] = [8_000, 16_000, 24_000, 48_000];

export const AudioCodec = { pcm16: 1 } as const;
export type AudioCodec = (typeof AudioCodec)[keyof typeof AudioCodec];

export interface AudioFrameHeader {
  readonly version: number;
  readonly codec: AudioCodec;
  readonly sampleRate: number;
  readonly sequence: number;
  readonly timestampMs: number;
}

export interface AudioFrame {
  readonly header: AudioFrameHeader;
  readonly payload: Uint8Array;
}

export type AudioFrameDecodeResult =
  | { readonly ok: true; readonly frame: AudioFrame }
  | { readonly ok: false; readonly reason: string };

export function encodeAudioFrame(
  header: Omit<AudioFrameHeader, "version">,
  payload: Uint8Array,
): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(AUDIO_FRAME_HEADER_BYTES + payload.byteLength);
  const view = new DataView(bytes.buffer);
  view.setUint8(0, AUDIO_FRAME_VERSION);
  view.setUint8(1, header.codec);
  view.setUint16(2, header.sampleRate, true);
  view.setUint32(4, header.sequence, true);
  view.setUint32(8, header.timestampMs, true);
  bytes.set(payload, AUDIO_FRAME_HEADER_BYTES);
  return bytes;
}

export function decodeAudioFrame(bytes: Uint8Array): AudioFrameDecodeResult {
  if (bytes.byteLength < AUDIO_FRAME_HEADER_BYTES) {
    return { ok: false, reason: "frame shorter than header" };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(0);
  if (version !== AUDIO_FRAME_VERSION) {
    return { ok: false, reason: `unsupported frame version ${version}` };
  }
  const codec = view.getUint8(1);
  if (codec !== AudioCodec.pcm16) {
    return { ok: false, reason: `unsupported codec ${codec}` };
  }
  const sampleRate = view.getUint16(2, true);
  if (!SUPPORTED_SAMPLE_RATES.includes(sampleRate)) {
    return { ok: false, reason: `unsupported sample rate ${sampleRate}` };
  }
  const payload = bytes.subarray(AUDIO_FRAME_HEADER_BYTES);
  if (payload.byteLength === 0 || payload.byteLength > AUDIO_FRAME_MAX_PAYLOAD_BYTES) {
    return { ok: false, reason: "payload size out of range" };
  }
  if (payload.byteLength % 2 !== 0) {
    return { ok: false, reason: "PCM16 payload must have an even byte length" };
  }
  return {
    ok: true,
    frame: {
      header: {
        version,
        codec,
        sampleRate,
        sequence: view.getUint32(4, true),
        timestampMs: view.getUint32(8, true),
      },
      payload,
    },
  };
}
