import { serverMessage, type ClientMessage, type ServerMessage } from "@walkie/protocol";

type Waiter = { predicate: (message: ServerMessage) => boolean; resolve: (message: ServerMessage) => void };

/** A protocol-aware WebSocket test client that records everything it receives. */
export class TestClient {
  readonly messages: ServerMessage[] = [];
  readonly audio: Uint8Array[] = [];
  private readonly waiters: Waiter[] = [];
  private closeInfo: { code: number; reason: string } | null = null;
  private closeWaiters: ((info: { code: number; reason: string }) => void)[] = [];

  private constructor(private readonly socket: WebSocket) {
    socket.binaryType = "arraybuffer";
    socket.addEventListener("message", (event: MessageEvent) => {
      if (event.data instanceof ArrayBuffer) {
        this.audio.push(new Uint8Array(event.data));
        return;
      }
      const message = serverMessage.parse(JSON.parse(String(event.data)));
      this.messages.push(message);
      for (const waiter of [...this.waiters]) {
        if (waiter.predicate(message)) {
          this.waiters.splice(this.waiters.indexOf(waiter), 1);
          waiter.resolve(message);
        }
      }
    });
    socket.addEventListener("close", (event: CloseEvent) => {
      this.closeInfo = { code: event.code, reason: event.reason };
      for (const waiter of this.closeWaiters.splice(0)) {
        waiter(this.closeInfo);
      }
    });
  }

  static async connect(url: string): Promise<TestClient> {
    const socket = new WebSocket(url);
    const client = new TestClient(socket);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => {
        resolve();
      });
      socket.addEventListener("error", () => {
        reject(new Error("connect failed"));
      });
    });
    return client;
  }

  send(message: ClientMessage): void {
    this.socket.send(JSON.stringify(message));
  }

  sendRaw(data: string | Uint8Array<ArrayBuffer>): void {
    this.socket.send(data);
  }

  waitFor<T extends ServerMessage["type"]>(
    type: T,
    predicate: (message: Extract<ServerMessage, { type: T }>) => boolean = () => true,
    timeoutMs = 3_000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const matches = (message: ServerMessage): message is Extract<ServerMessage, { type: T }> =>
      message.type === type && predicate(message as Extract<ServerMessage, { type: T }>);
    const existing = this.messages.find(matches);
    if (existing !== undefined) {
      this.messages.splice(this.messages.indexOf(existing), 1);
      return Promise.resolve(existing);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`timed out waiting for ${type}`));
      }, timeoutMs);
      this.waiters.push({
        predicate: (message) => matches(message),
        resolve: (message) => {
          clearTimeout(timer);
          this.messages.splice(this.messages.indexOf(message), 1);
          if (matches(message)) {
            resolve(message);
          }
        },
      });
    });
  }

  waitForClose(timeoutMs = 3_000): Promise<{ code: number; reason: string }> {
    if (this.closeInfo !== null) {
      return Promise.resolve(this.closeInfo);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error("timed out waiting for close"));
      }, timeoutMs);
      this.closeWaiters.push((info) => {
        clearTimeout(timer);
        resolve(info);
      });
    });
  }

  close(): void {
    this.socket.close();
  }
}

export async function waitUntil(condition: () => boolean, timeoutMs = 3_000): Promise<void> {
  const started = Date.now();
  while (!condition()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error("condition not met in time");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
