import { NotFound, ValidationFailed } from "@core/errors";
import {
  newTransmission,
  withFailure,
  withTranscript,
  type Speaker,
  type Transmission,
} from "../domain/transmission";
import { encodePcm16Wav, readWavInfo } from "../domain/wav";
import type {
  SpeechToText,
  TranscriptEvents,
  TransmissionPage,
  TransmissionRepository,
} from "../ports/transcription-ports";

interface LiveClip {
  readonly transmissionId: string;
  readonly channelId: string;
  readonly speaker: Speaker;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly sampleRate: number;
  readonly pcm: Uint8Array;
}

interface UploadedClip {
  readonly channelId: string;
  readonly speaker: Speaker;
  readonly wav: Uint8Array;
}

export interface TranscriptionLimits {
  readonly maxClipMs: number;
  readonly minClipMs: number;
  /** Transcriptions running at once in this process; further clips wait in memory. */
  readonly maxConcurrent: number;
  /** Clips allowed to wait; beyond this a clip fails at once instead of growing memory without bound. */
  readonly maxWaiting: number;
}

type ErrorReporter = (error: unknown, context: Readonly<Record<string, string>>) => void;

const FAILURE_REASON = "Transcription is unavailable right now";
const OVERLOADED_REASON = "Too many transmissions are being transcribed right now";

interface PendingClip {
  readonly transmission: Transmission;
  readonly wav: Uint8Array;
}

/**
 * Transcribes clips straight from memory. Audio is never written to Redis, disk or object storage:
 * it lives in this process only until the speech-to-text call returns, then it is dropped.
 */
export class TranscriptionService {
  private running = 0;
  private readonly waiting: PendingClip[] = [];
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    private readonly repository: TransmissionRepository,
    private readonly speechToText: SpeechToText,
    private readonly events: TranscriptEvents,
    private readonly limits: TranscriptionLimits,
    private readonly reportError: ErrorReporter,
    private readonly now: () => Date = () => new Date(),
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  async ingestLiveClip(clip: LiveClip): Promise<Transmission | null> {
    const durationMs = clip.endedAt.getTime() - clip.startedAt.getTime();
    const audioMs = Math.round((clip.pcm.byteLength / (clip.sampleRate * 2)) * 1000);
    if (audioMs < this.limits.minClipMs) {
      return null;
    }
    const transmission = newTransmission({
      id: clip.transmissionId,
      channelId: clip.channelId,
      speaker: clip.speaker,
      source: "live",
      startedAt: clip.startedAt,
      endedAt: clip.endedAt,
      durationMs: Math.max(durationMs, audioMs),
    });
    await this.accept(transmission, encodePcm16Wav(clip.pcm, clip.sampleRate));
    return transmission;
  }

  async ingestUpload(clip: UploadedClip): Promise<Transmission> {
    const info = readWavInfo(clip.wav);
    if (info === null) {
      throw new ValidationFailed("Body must be an uncompressed PCM WAV file");
    }
    if (info.durationMs < this.limits.minClipMs || info.durationMs > this.limits.maxClipMs) {
      throw new ValidationFailed(
        `Clip must be between ${this.limits.minClipMs} ms and ${this.limits.maxClipMs} ms long`,
      );
    }
    const endedAt = this.now();
    const transmission = newTransmission({
      id: this.newId(),
      channelId: clip.channelId,
      speaker: clip.speaker,
      source: "upload",
      startedAt: new Date(endedAt.getTime() - info.durationMs),
      endedAt,
      durationMs: info.durationMs,
    });
    await this.accept(transmission, clip.wav);
    return transmission;
  }

  /** Resolves once every transcription started so far has finished; used by graceful shutdown and tests. */
  async drain(): Promise<void> {
    while (this.inFlight.size > 0 || this.waiting.length > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
  }

  async list(channelId: string, limit: number, before: Date | null): Promise<TransmissionPage> {
    return this.repository.list(channelId, limit, before);
  }

  async get(channelId: string, id: string): Promise<Transmission> {
    const transmission = await this.repository.get(channelId, id);
    if (transmission === null) {
      throw new NotFound(`Transmission ${id} not found`);
    }
    return transmission;
  }

  async deleteHistory(channelId: string): Promise<void> {
    await this.repository.deleteChannel(channelId);
  }

  async transcriptsSince(channelId: string, since: Date, limit: number): Promise<Transmission[]> {
    const transmissions = await this.repository.listSince(channelId, since, limit);
    return transmissions.filter((transmission) => transmission.status === "ready" && transmission.transcript !== "");
  }

  private async accept(transmission: Transmission, wav: Uint8Array): Promise<void> {
    await this.repository.save(transmission);
    await this.events.created(transmission);
    if (this.running >= this.limits.maxConcurrent && this.waiting.length >= this.limits.maxWaiting) {
      this.track(this.fail(transmission, OVERLOADED_REASON));
      return;
    }
    this.waiting.push({ transmission, wav });
    this.startNext();
  }

  private startNext(): void {
    while (this.running < this.limits.maxConcurrent) {
      const next = this.waiting.shift();
      if (next === undefined) {
        return;
      }
      this.running += 1;
      this.track(
        this.transcribe(next).finally(() => {
          this.running -= 1;
          this.startNext();
        }),
      );
    }
  }

  private async transcribe({ transmission, wav }: PendingClip): Promise<void> {
    try {
      const { text } = await this.speechToText.transcribe({
        audio: wav,
        mimeType: "audio/wav",
        durationMs: transmission.durationMs,
      });
      const ready = withTranscript(transmission, text);
      await this.repository.save(ready);
      await this.events.ready(ready);
    } catch (error) {
      this.reportError(error, { transmissionId: transmission.id, channelId: transmission.channelId });
      await this.fail(transmission, FAILURE_REASON);
    }
  }

  private async fail(transmission: Transmission, reason: string): Promise<void> {
    const failed = withFailure(transmission, reason);
    await this.repository.save(failed);
    await this.events.failed(failed);
  }

  private track(task: Promise<void>): void {
    const tracked = task.catch((error: unknown) => {
      this.reportError(error, { stage: "transcription bookkeeping" });
    });
    this.inFlight.add(tracked);
    void tracked.finally(() => {
      this.inFlight.delete(tracked);
    });
  }
}
