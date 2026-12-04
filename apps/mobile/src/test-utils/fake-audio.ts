import type { AudioCapture, AudioPlayback, MicrophonePermission, MicrophonePermissionState, PcmChunk } from "@core/audio/audio-ports";

export class FakeAudioCapture implements AudioCapture {
  private onChunk: ((chunk: PcmChunk) => void) | null = null;
  failNextStart = false;
  starts = 0;
  stops = 0;

  async start(onChunk: (chunk: PcmChunk) => void): Promise<void> {
    this.starts += 1;
    if (this.failNextStart) {
      this.failNextStart = false;
      throw new Error("mic busy");
    }
    this.onChunk = onChunk;
  }

  async stop(): Promise<void> {
    this.stops += 1;
    this.onChunk = null;
  }

  get recording(): boolean {
    return this.onChunk !== null;
  }

  speak(samples: number[]): void {
    this.onChunk?.({ samples: new Int16Array(samples), sampleRate: 16_000 });
  }
}

export class FakeAudioPlayback implements AudioPlayback {
  readonly log: string[] = [];
  readonly chunks: PcmChunk[] = [];

  begin(): void {
    this.log.push("begin");
  }

  enqueue(chunk: PcmChunk): void {
    this.chunks.push(chunk);
  }

  end(): void {
    this.log.push("end");
  }
}

export class FakeMicrophonePermission implements MicrophonePermission {
  constructor(
    public state: MicrophonePermissionState = "granted",
    public answer: MicrophonePermissionState = "granted",
  ) {}

  async check(): Promise<MicrophonePermissionState> {
    return this.state;
  }

  async request(): Promise<MicrophonePermissionState> {
    this.state = this.answer;
    return this.answer;
  }
}
