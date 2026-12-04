import { serverMessage, type ClientMessage, type ServerMessage } from "@walkie/protocol";
import type { Logger } from "@core/logging/logger";
import { backoffDelay, type BackoffOptions } from "@shared/lib/backoff";

export type ConnectionStatus = "idle" | "connecting" | "open" | "reconnecting" | "unauthorized" | "closed";

export type Unsubscribe = () => void;

/** The single WebSocket to the server. Control messages are parsed with the protocol schemas; audio stays binary. */
export interface RealtimeClient {
  connect(token: string): void;
  disconnect(): void;
  status(): ConnectionStatus;
  onStatus(listener: (status: ConnectionStatus) => void): Unsubscribe;
  onMessage(listener: (message: ServerMessage) => void): Unsubscribe;
  onAudio(listener: (frame: Uint8Array) => void): Unsubscribe;
  send(message: ClientMessage): boolean;
  sendBinary(bytes: Uint8Array): boolean;
}

/** The subset of the WebSocket API this client uses, so tests can supply a fake. */
export interface SocketLike {
  binaryType: string;
  readonly readyState: number;
  onopen: (() => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  send(data: string | ArrayBuffer): void;
  close(code?: number, reason?: string): void;
}

export type SocketFactory = (url: string) => SocketLike;

export interface RealtimeClientOptions {
  readonly url: string;
  readonly logger: Logger;
  readonly socketFactory?: SocketFactory;
  readonly backoff?: BackoffOptions;
  readonly random?: () => number;
}

const OPEN = 1;
const POLICY_VIOLATION = 1008;
const NORMAL_CLOSURE = 1000;
const DEFAULT_BACKOFF: BackoffOptions = { baseMs: 500, maxMs: 15_000 };

const defaultSocketFactory: SocketFactory = (url) => new WebSocket(url) as unknown as SocketLike;

function toBytes(data: unknown): Uint8Array | null {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return null;
}

export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const socketFactory = options.socketFactory ?? defaultSocketFactory;
  const backoff = options.backoff ?? DEFAULT_BACKOFF;
  const statusListeners = new Set<(status: ConnectionStatus) => void>();
  const messageListeners = new Set<(message: ServerMessage) => void>();
  const audioListeners = new Set<(frame: Uint8Array) => void>();

  let socket: SocketLike | null = null;
  let token: string | null = null;
  let status: ConnectionStatus = "idle";
  let attempt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  function setStatus(next: ConnectionStatus): void {
    if (next === status) {
      return;
    }
    status = next;
    for (const listener of statusListeners) {
      listener(next);
    }
  }

  function clearRetry(): void {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function handleText(text: string): void {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      options.logger.warn("ignored a non-JSON control message");
      return;
    }
    const parsed = serverMessage.safeParse(json);
    if (!parsed.success) {
      options.logger.warn("ignored an unknown server message");
      return;
    }
    for (const listener of messageListeners) {
      listener(parsed.data);
    }
  }

  function scheduleReconnect(): void {
    clearRetry();
    setStatus("reconnecting");
    const delay = backoffDelay(attempt, backoff, options.random);
    attempt += 1;
    retryTimer = setTimeout(open, delay);
  }

  function open(): void {
    retryTimer = null;
    if (token === null) {
      return;
    }
    setStatus(attempt === 0 ? "connecting" : "reconnecting");
    const next = socketFactory(`${options.url}?token=${encodeURIComponent(token)}`);
    next.binaryType = "arraybuffer";
    socket = next;

    next.onopen = () => {
      attempt = 0;
      setStatus("open");
    };
    next.onmessage = (event) => {
      if (typeof event.data === "string") {
        handleText(event.data);
        return;
      }
      const bytes = toBytes(event.data);
      if (bytes !== null) {
        for (const listener of audioListeners) {
          listener(bytes);
        }
      }
    };
    next.onerror = () => {
      options.logger.debug("realtime socket error");
    };
    next.onclose = (event) => {
      if (socket !== next) {
        return;
      }
      socket = null;
      if (event.code === POLICY_VIOLATION) {
        token = null;
        setStatus("unauthorized");
        return;
      }
      if (token === null) {
        setStatus("closed");
        return;
      }
      options.logger.info("realtime connection lost", { code: event.code });
      scheduleReconnect();
    };
  }

  return {
    connect(nextToken) {
      if (token === nextToken && socket !== null) {
        return;
      }
      clearRetry();
      socket?.close(NORMAL_CLOSURE, "reconnecting");
      socket = null;
      token = nextToken;
      attempt = 0;
      open();
    },
    disconnect() {
      token = null;
      clearRetry();
      const current = socket;
      socket = null;
      current?.close(NORMAL_CLOSURE, "signed out");
      setStatus("closed");
    },
    status: () => status,
    onStatus(listener) {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
    onMessage(listener) {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onAudio(listener) {
      audioListeners.add(listener);
      return () => audioListeners.delete(listener);
    },
    send(message) {
      if (socket === null || socket.readyState !== OPEN) {
        return false;
      }
      socket.send(JSON.stringify(message));
      return true;
    },
    sendBinary(bytes) {
      if (socket === null || socket.readyState !== OPEN) {
        return false;
      }
      socket.send(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
      return true;
    },
  };
}
