import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { WebSocket, RawData } from "ws";
import {
  clientMessage,
  type ClientMessage,
  type ClientMessageType,
  type ErrorCode,
  type ServerMessage,
  type User,
} from "@walkie/protocol";
import { AppError, type AppErrorCode } from "@core/errors";
import type { Logger } from "@core/logging";
import type { AppMetrics } from "@core/metrics";
import type { PubSub } from "@core/redis";
import { ChannelHub } from "./channel-hub";
import { CloseCode, type Session } from "./session";
import { SocketSession } from "./socket-session";

type Authenticator = (token: string) => Promise<User>;

type MessageOf<K extends ClientMessageType> = Extract<ClientMessage, { type: K }>;
type MessageHandler<K extends ClientMessageType> = (session: Session, message: MessageOf<K>) => Promise<void>;
type MessageHandlers = { [K in ClientMessageType]?: MessageHandler<K> };
type SessionHook = (session: Session) => Promise<void>;
type AudioHandler = (session: Session, frame: Uint8Array) => Promise<void>;
type HeartbeatHook = (channelIds: readonly string[]) => Promise<void>;

interface GatewayOptions {
  readonly path: string;
  readonly heartbeatIntervalMs: number;
  readonly authenticate: Authenticator;
  readonly pubsub: PubSub;
  readonly logger: Logger;
  readonly metrics: AppMetrics;
}

const MAX_PENDING_BEFORE_AUTH = 20;

const PROTOCOL_ERROR_CODES: Readonly<Record<AppErrorCode, ErrorCode>> = {
  validation_failed: "invalid_message",
  unauthorized: "forbidden",
  forbidden: "forbidden",
  not_found: "not_found",
  conflict: "conflict",
  rate_limited: "rate_limited",
  upstream_unavailable: "internal",
  internal: "internal",
};

function tokenFrom(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim();
  }
  const query = request.query;
  if (typeof query === "object" && query !== null && "token" in query && typeof query.token === "string") {
    return query.token;
  }
  return null;
}

function toBytes(data: RawData): Uint8Array {
  if (Array.isArray(data)) {
    return Buffer.concat(data);
  }
  return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}

/**
 * The realtime edge: authenticates sockets, keeps the local connection registry,
 * runs heartbeats and routes validated messages to module handlers.
 */
export class Gateway {
  readonly hub: ChannelHub;
  private readonly sessions = new Map<string, SocketSession>();
  private readonly handlers: MessageHandlers = {};
  private readonly disconnectHooks: SessionHook[] = [];
  private readonly heartbeatHooks: HeartbeatHook[] = [];
  private audioHandler: AudioHandler | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private accepting = true;

  constructor(private readonly options: GatewayOptions) {
    this.hub = new ChannelHub(options.pubsub, options.logger, options.metrics.relayFramesDropped);
  }

  on<K extends ClientMessageType>(type: K, handler: MessageHandler<K>): void {
    Object.assign(this.handlers, { [type]: handler });
  }

  onAudio(handler: AudioHandler): void {
    this.audioHandler = handler;
  }

  onDisconnect(hook: SessionHook): void {
    this.disconnectHooks.push(hook);
  }

  onHeartbeat(hook: HeartbeatHook): void {
    this.heartbeatHooks.push(hook);
  }

  register(app: FastifyInstance): void {
    app.get(this.options.path, { websocket: true }, (socket, request) => {
      this.accept(socket, request);
    });
    this.heartbeat = setInterval(() => {
      this.beat().catch((error: unknown) => {
        this.options.logger.error({ err: error }, "heartbeat failed");
      });
    }, this.options.heartbeatIntervalMs);
  }

  async joinChannel(session: Session, channelId: string): Promise<void> {
    await this.hub.add(this.socketSession(session), channelId);
  }

  /** This node's sessions that are currently in the channel. */
  localSessions(channelId: string): Session[] {
    return this.hub
      .localSessionIds(channelId)
      .map((id) => this.sessions.get(id))
      .filter((session): session is SocketSession => session !== undefined);
  }

  async leaveChannel(session: Session): Promise<void> {
    await this.hub.remove(this.socketSession(session));
  }

  /** Stops accepting sockets, runs disconnect hooks for every session, then closes them with 1001. */
  async shutdown(): Promise<void> {
    this.accepting = false;
    if (this.heartbeat !== null) {
      clearInterval(this.heartbeat);
    }
    await Promise.all(
      [...this.sessions.values()].map(async (session) => {
        await this.disconnect(session);
        session.close(CloseCode.goingAway, "server shutting down");
      }),
    );
  }

  private accept(socket: WebSocket, request: FastifyRequest): void {
    if (!this.accepting) {
      socket.close(CloseCode.goingAway, "server shutting down");
      return;
    }
    const pending: { data: RawData; isBinary: boolean }[] = [];
    let session: SocketSession | null = null;

    socket.on("message", (data: RawData, isBinary: boolean) => {
      if (session === null) {
        if (pending.length < MAX_PENDING_BEFORE_AUTH) {
          pending.push({ data, isBinary });
        }
        return;
      }
      this.receive(session, data, isBinary);
    });

    socket.on("close", () => {
      if (session !== null) {
        const closed = session;
        this.disconnect(closed).catch((error: unknown) => {
          this.options.logger.error({ err: error, sessionId: closed.id }, "disconnect cleanup failed");
        });
      }
    });

    socket.on("error", (error) => {
      this.options.logger.warn({ err: error, sessionId: session?.id }, "socket error");
    });

    const token = tokenFrom(request);
    if (token === null) {
      socket.close(CloseCode.policyViolation, "missing token");
      return;
    }

    this.options
      .authenticate(token)
      .then((user) => {
        if (socket.readyState !== socket.OPEN) {
          return;
        }
        const authenticated = new SocketSession(randomUUID(), user, socket);
        socket.on("pong", () => {
          authenticated.alive = true;
        });
        this.sessions.set(authenticated.id, authenticated);
        this.options.metrics.activeConnections.inc();
        session = authenticated;
        this.options.logger.info({ sessionId: authenticated.id, userId: user.id }, "session connected");
        authenticated.send({ type: "session.ready", sessionId: authenticated.id, user });
        for (const message of pending.splice(0)) {
          this.receive(authenticated, message.data, message.isBinary);
        }
      })
      .catch(() => {
        socket.close(CloseCode.policyViolation, "invalid token");
      });
  }

  private receive(session: SocketSession, data: RawData, isBinary: boolean): void {
    if (isBinary) {
      if (!session.audioLimiter.tryTake()) {
        this.options.metrics.relayFramesRejected.inc({ reason: "rate_limited" });
        return;
      }
      const frame = toBytes(data);
      this.run(session, async () => {
        await this.audioHandler?.(session, frame);
      });
      return;
    }
    if (!session.controlLimiter.tryTake()) {
      this.sendError(session, "rate_limited", "Too many messages");
      return;
    }
    const message = this.parse(toBytes(data));
    if (message === null) {
      this.sendError(session, "invalid_message", "Message does not match the protocol");
      return;
    }
    this.run(session, async () => {
      await this.dispatch(session, message);
    });
  }

  private parse(bytes: Uint8Array): ClientMessage | null {
    let json: unknown;
    try {
      json = JSON.parse(Buffer.from(bytes).toString("utf8"));
    } catch {
      return null;
    }
    const result = clientMessage.safeParse(json);
    return result.success ? result.data : null;
  }

  private async dispatch(session: Session, message: ClientMessage): Promise<void> {
    const handler = this.handlers[message.type] as MessageHandler<typeof message.type> | undefined;
    if (handler === undefined) {
      this.sendError(session, "invalid_message", `Unsupported message type ${message.type}`);
      return;
    }
    await handler(session, message);
  }

  private run(session: SocketSession, task: () => Promise<void>): void {
    session.enqueue(task).catch((error: unknown) => {
      this.handleError(session, error);
    });
  }

  private handleError(session: Session, error: unknown): void {
    if (error instanceof AppError) {
      this.sendError(session, PROTOCOL_ERROR_CODES[error.code], error.message);
      return;
    }
    this.options.logger.error({ err: error, sessionId: session.id }, "message handler failed");
    this.sendError(session, "internal", "Internal server error");
  }

  private sendError(session: Session, code: ErrorCode, message: string): void {
    const payload: ServerMessage = { type: "error", code, message };
    session.send(payload);
  }

  private async disconnect(session: SocketSession): Promise<void> {
    if (session.closing) {
      return;
    }
    session.closing = true;
    await session.enqueue(async () => {
      for (const hook of this.disconnectHooks) {
        try {
          await hook(session);
        } catch (error) {
          this.options.logger.error({ err: error, sessionId: session.id }, "disconnect hook failed");
        }
      }
      await this.hub.remove(session);
    });
    this.sessions.delete(session.id);
    this.options.metrics.activeConnections.dec();
    this.options.logger.info({ sessionId: session.id, userId: session.user.id }, "session disconnected");
  }

  private async beat(): Promise<void> {
    for (const session of this.sessions.values()) {
      if (!session.alive) {
        session.terminate();
        continue;
      }
      session.alive = false;
      session.ping();
    }
    const channelIds = this.hub.localChannelIds();
    for (const hook of this.heartbeatHooks) {
      try {
        await hook(channelIds);
      } catch (error) {
        this.options.logger.error({ err: error }, "heartbeat hook failed");
      }
    }
  }

  private socketSession(session: Session): SocketSession {
    const found = this.sessions.get(session.id);
    if (found === undefined) {
      throw new Error(`Unknown session ${session.id}`);
    }
    return found;
  }
}
