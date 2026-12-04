import {
  isRenewalDue,
  pcm16BytesPerSecond,
  Recording,
  type IncomingFrame,
  type SpeakerRef,
} from "../domain/recording";
import type { AudioFanout, ClipSink, FloorGate, RelayObserver, StopReason } from "../ports/relay-ports";

export interface Speaker {
  readonly id: string;
  readonly user: SpeakerRef;
  readonly channelId: string | null;
}

type StartResult =
  | { readonly granted: true; readonly transmissionId: string; readonly maxDurationMs: number }
  | { readonly granted: false; readonly reason: "busy" | "not_in_channel"; readonly speaker: SpeakerRef | null };

type FrameResult = "accepted" | "no_floor" | "duplicate" | "sample_rate_mismatch" | "too_long" | "lease_lost";

interface ActiveTransmission {
  readonly recording: Recording;
  lastRenewedAt: number;
  readonly idleTimer: NodeJS.Timeout;
  readonly maxTimer: NodeJS.Timeout;
}

/**
 * Live transmissions of speakers connected to this node. The floor lease in Redis is the source of truth
 * for who may talk; this only holds the audio buffer and timers for the local speaker.
 */
export class TransmissionService {
  private readonly active = new Map<string, ActiveTransmission>();

  constructor(
    private readonly floor: FloorGate,
    private readonly fanout: AudioFanout,
    private readonly clips: ClipSink,
    private readonly observer: RelayObserver,
    private readonly now: () => number = Date.now,
  ) {}

  async start(speaker: Speaker, channelId: string): Promise<StartResult> {
    if (speaker.channelId !== channelId) {
      return { granted: false, reason: "not_in_channel", speaker: null };
    }
    const { maxTransmissionMs, leaseMs } = this.floor.policy;
    const existing = this.active.get(speaker.id);
    if (existing !== undefined && existing.recording.channelId === channelId) {
      return { granted: true, transmissionId: existing.recording.transmissionId, maxDurationMs: maxTransmissionMs };
    }
    const result = await this.floor.request(channelId, { sessionId: speaker.id, user: speaker.user });
    if (!result.granted) {
      return { granted: false, reason: "busy", speaker: result.holder?.user ?? null };
    }
    const startedAt = this.now();
    const recording = new Recording(
      result.holder.transmissionId,
      channelId,
      speaker.user,
      startedAt,
      pcm16BytesPerSecond,
      maxTransmissionMs,
    );
    this.active.set(speaker.id, {
      recording,
      lastRenewedAt: startedAt,
      idleTimer: setTimeout(() => {
        this.stopInBackground(speaker.id, "expired");
      }, leaseMs),
      maxTimer: setTimeout(() => {
        this.stopInBackground(speaker.id, "max_duration");
      }, maxTransmissionMs),
    });
    this.observer.transmissionStarted();
    return { granted: true, transmissionId: recording.transmissionId, maxDurationMs: maxTransmissionMs };
  }

  async receiveFrame(sessionId: string, frame: IncomingFrame, raw: Uint8Array): Promise<FrameResult> {
    const transmission = this.active.get(sessionId);
    if (transmission === undefined) {
      this.observer.frameRejected("no_floor");
      return "no_floor";
    }
    const { recording } = transmission;
    const appended = recording.append(frame);
    if (appended === "too_long") {
      this.observer.frameRejected(appended);
      await this.stop(sessionId, "max_duration");
      return appended;
    }
    if (appended !== "accepted") {
      this.observer.frameRejected(appended);
      return appended;
    }
    transmission.idleTimer.refresh();
    this.observer.frameAccepted();
    await this.fanout.publish(recording.channelId, sessionId, raw);

    const now = this.now();
    if (isRenewalDue(transmission.lastRenewedAt, now, this.floor.policy.leaseMs)) {
      transmission.lastRenewedAt = now;
      if (!(await this.floor.renew(recording.channelId, sessionId))) {
        await this.stop(sessionId, "expired");
        return "lease_lost";
      }
    }
    return "accepted";
  }

  async stop(sessionId: string, reason: StopReason): Promise<void> {
    const transmission = this.active.get(sessionId);
    if (transmission === undefined) {
      return;
    }
    this.active.delete(sessionId);
    clearTimeout(transmission.idleTimer);
    clearTimeout(transmission.maxTimer);
    this.observer.transmissionEnded();
    const { recording } = transmission;
    await this.floor.release(recording.channelId, sessionId, reason);
    const clip = recording.finish(this.now());
    if (clip !== null) {
      await this.clips.submit(clip);
    }
  }

  async stopAll(reason: StopReason): Promise<void> {
    await Promise.all([...this.active.keys()].map(async (sessionId) => this.stop(sessionId, reason)));
  }

  private stopInBackground(sessionId: string, reason: StopReason): void {
    this.stop(sessionId, reason).catch((error: unknown) => {
      this.observer.error(error, { sessionId, reason });
    });
  }
}
