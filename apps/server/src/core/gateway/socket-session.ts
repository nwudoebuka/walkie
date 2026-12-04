import type { WebSocket } from "@fastify/websocket";
import type { ServerMessage, User } from "@walkie/protocol";
import type { Session } from "./session";
import { TokenBucket } from "./token-bucket";

const LISTENER_BUFFER_LIMIT_BYTES = 256 * 1024;

export class SocketSession implements Session {
  channelId: string | null = null;
  alive = true;
  closing = false;
  readonly controlLimiter = new TokenBucket(40, 20);
  readonly audioLimiter = new TokenBucket(150, 75);
  private work: Promise<void> = Promise.resolve();

  constructor(
    readonly id: string,
    readonly user: User,
    private readonly socket: WebSocket,
  ) {}

  get isOpen(): boolean {
    return this.socket.readyState === this.socket.OPEN;
  }

  send(message: ServerMessage): void {
    if (this.isOpen) {
      this.socket.send(JSON.stringify(message));
    }
  }

  sendRaw(payload: string): void {
    if (this.isOpen) {
      this.socket.send(payload);
    }
  }

  sendAudio(frame: Uint8Array): boolean {
    if (!this.isOpen || this.socket.bufferedAmount > LISTENER_BUFFER_LIMIT_BYTES) {
      return false;
    }
    this.socket.send(frame, { binary: true });
    return true;
  }

  close(code: number, reason: string): void {
    this.socket.close(code, reason);
  }

  ping(): void {
    this.socket.ping();
  }

  terminate(): void {
    this.socket.terminate();
  }

  /** Runs tasks one after another so a connection's messages are handled in the order they arrived. */
  enqueue(task: () => Promise<void>): Promise<void> {
    const next = this.work.then(task);
    this.work = next.catch(() => undefined);
    return next;
  }
}
