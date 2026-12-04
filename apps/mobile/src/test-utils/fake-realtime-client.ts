import type { ClientMessage, ServerMessage } from "@walkie/protocol";
import type { ConnectionStatus, RealtimeClient } from "@core/network/realtime-client";

/** In-memory RealtimeClient: records what the app sends and lets tests push server events. */
export class FakeRealtimeClient implements RealtimeClient {
  readonly sent: ClientMessage[] = [];
  readonly sentBinary: Uint8Array[] = [];
  online = true;
  private currentStatus: ConnectionStatus = "open";
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  private readonly messageListeners = new Set<(message: ServerMessage) => void>();
  private readonly audioListeners = new Set<(frame: Uint8Array) => void>();

  connect(): void {
    this.setStatus("open");
  }

  disconnect(): void {
    this.setStatus("closed");
  }

  readonly status = (): ConnectionStatus => this.currentStatus;

  onStatus(listener: (status: ConnectionStatus) => void) {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onMessage(listener: (message: ServerMessage) => void) {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onAudio(listener: (frame: Uint8Array) => void) {
    this.audioListeners.add(listener);
    return () => {
      this.audioListeners.delete(listener);
    };
  }

  send(message: ClientMessage): boolean {
    if (!this.online) {
      return false;
    }
    this.sent.push(message);
    return true;
  }

  sendBinary(bytes: Uint8Array): boolean {
    if (!this.online) {
      return false;
    }
    this.sentBinary.push(bytes);
    return true;
  }

  emit(message: ServerMessage): void {
    for (const listener of this.messageListeners) {
      listener(message);
    }
  }

  emitAudio(frame: Uint8Array): void {
    for (const listener of this.audioListeners) {
      listener(frame);
    }
  }

  setStatus(status: ConnectionStatus): void {
    this.currentStatus = status;
    for (const listener of this.statusListeners) {
      listener(status);
    }
  }
}
