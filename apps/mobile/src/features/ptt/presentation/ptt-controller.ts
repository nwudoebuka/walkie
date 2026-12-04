import type { Logger } from "@core/logging/logger";
import type { FloorGateway, Unsubscribe } from "../domain/floor-gateway";
import { IDLE, transition, type PttEffect, type PttEvent, type PttState } from "../domain/ptt-machine";

/** Holds the push-to-talk state for one channel outside React and runs the machine's side effects. */
export class PttController {
  private state: PttState = IDLE;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly gateway: FloorGateway,
    private readonly channelId: string,
    private readonly selfId: string,
    private readonly logger: Logger,
  ) {}

  readonly getState = (): PttState => this.state;

  readonly subscribe = (listener: () => void): Unsubscribe => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly dispatch = (event: PttEvent): void => {
    const next = transition(this.state, event, this.selfId);
    if (next.state !== this.state) {
      this.state = next.state;
      for (const listener of this.listeners) {
        listener();
      }
    }
    for (const effect of next.effects) {
      this.run(effect);
    }
  };

  attach(): Unsubscribe {
    const detach = this.gateway.attach(this.channelId, this.dispatch);
    return () => {
      detach();
      this.abandon();
    };
  }

  private abandon(): void {
    if (this.state.kind === "talking" || this.state.kind === "requesting") {
      this.gateway.stopStreaming().catch((error: unknown) => this.logger.warn("could not stop the microphone", { error }));
      this.gateway.releaseFloor(this.channelId);
    }
    this.state = IDLE;
  }

  private run(effect: PttEffect): void {
    switch (effect) {
      case "requestFloor":
        if (!this.gateway.requestFloor(this.channelId)) {
          this.state = IDLE;
          this.dispatch({ type: "blocked", reason: "offline" });
        }
        return;
      case "releaseFloor":
        this.gateway.releaseFloor(this.channelId);
        return;
      case "startStreaming":
        this.gateway.startStreaming().catch((error: unknown) => {
          this.logger.warn("could not start the microphone", { error });
          this.dispatch({ type: "captureFailed" });
        });
        return;
      case "stopStreaming":
        this.gateway.stopStreaming().catch((error: unknown) => this.logger.warn("could not stop the microphone", { error }));
        return;
    }
  }
}
