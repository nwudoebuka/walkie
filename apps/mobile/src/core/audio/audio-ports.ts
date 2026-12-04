/** Mono speech audio at a fixed rate, as 16-bit signed samples. */
export interface PcmChunk {
  readonly samples: Int16Array;
  readonly sampleRate: number;
}

/** Microphone capture. Chunks arrive on the JS thread and must go straight to the transport, never into React state. */
export interface AudioCapture {
  start(onChunk: (chunk: PcmChunk) => void): Promise<void>;
  stop(): Promise<void>;
}

/** Live playback of incoming speech, with a small jitter buffer. */
export interface AudioPlayback {
  /** Starts a new transmission: drops anything still scheduled from the previous speaker. */
  begin(): void;
  enqueue(chunk: PcmChunk): void;
  end(): void;
}

export type MicrophonePermissionState = "granted" | "denied" | "undetermined";

export interface MicrophonePermission {
  check(): Promise<MicrophonePermissionState>;
  request(): Promise<MicrophonePermissionState>;
}
