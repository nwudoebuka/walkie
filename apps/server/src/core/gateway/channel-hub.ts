import type { ServerMessage } from "@walkie/protocol";
import type { Logger } from "@core/logging";
import type { Counter } from "@core/metrics";
import type { PubSub, PubSubHandler } from "@core/redis";
import type { SocketSession } from "./socket-session";

const eventsTopic = (channelId: string): string => `walkie:channel:${channelId}:events`;
const audioTopic = (channelId: string): string => `walkie:channel:${channelId}:audio`;

interface LocalChannel {
  readonly sessions: Set<SocketSession>;
  readonly onEvent: PubSubHandler;
  readonly onAudio: PubSubHandler;
}

/**
 * Channel membership of local connections plus cross-node fan-out.
 * Every node publishes to Redis and delivers only to its own sockets, so nodes stay stateless.
 */
export class ChannelHub {
  private readonly channels = new Map<string, LocalChannel>();

  constructor(
    private readonly pubsub: PubSub,
    private readonly logger: Logger,
    private readonly framesDropped: Counter,
  ) {}

  async add(session: SocketSession, channelId: string): Promise<void> {
    const existing = this.channels.get(channelId);
    if (existing !== undefined) {
      existing.sessions.add(session);
      session.channelId = channelId;
      return;
    }
    const channel: LocalChannel = {
      sessions: new Set([session]),
      onEvent: (message) => {
        this.deliverEvent(channelId, message);
      },
      onAudio: (message) => {
        this.deliverAudio(channelId, message);
      },
    };
    this.channels.set(channelId, channel);
    session.channelId = channelId;
    await Promise.all([
      this.pubsub.subscribe(eventsTopic(channelId), channel.onEvent),
      this.pubsub.subscribe(audioTopic(channelId), channel.onAudio),
    ]);
  }

  async remove(session: SocketSession): Promise<void> {
    const channelId = session.channelId;
    if (channelId === null) {
      return;
    }
    session.channelId = null;
    const channel = this.channels.get(channelId);
    if (channel === undefined) {
      return;
    }
    channel.sessions.delete(session);
    if (channel.sessions.size > 0) {
      return;
    }
    this.channels.delete(channelId);
    await Promise.all([
      this.pubsub.unsubscribe(eventsTopic(channelId), channel.onEvent),
      this.pubsub.unsubscribe(audioTopic(channelId), channel.onAudio),
    ]);
  }

  async broadcast(channelId: string, message: ServerMessage): Promise<void> {
    await this.pubsub.publish(eventsTopic(channelId), JSON.stringify(message));
  }

  async broadcastAudio(channelId: string, senderSessionId: string, frame: Uint8Array): Promise<void> {
    const sender = Buffer.from(senderSessionId, "utf8");
    const envelope = Buffer.concat([Buffer.from([sender.byteLength]), sender, frame]);
    await this.pubsub.publish(audioTopic(channelId), envelope);
  }

  localChannelIds(): string[] {
    return [...this.channels.keys()];
  }

  localSessionIds(channelId: string): string[] {
    return [...(this.channels.get(channelId)?.sessions ?? [])].map((session) => session.id);
  }

  private deliverEvent(channelId: string, message: Buffer): void {
    const payload = message.toString("utf8");
    for (const session of this.channels.get(channelId)?.sessions ?? []) {
      if (session.isOpen) {
        session.sendRaw(payload);
      }
    }
  }

  private deliverAudio(channelId: string, envelope: Buffer): void {
    const senderLength = envelope.readUInt8(0);
    const senderSessionId = envelope.subarray(1, 1 + senderLength).toString("utf8");
    const frame = envelope.subarray(1 + senderLength);
    for (const session of this.channels.get(channelId)?.sessions ?? []) {
      if (session.id === senderSessionId) {
        continue;
      }
      if (!session.sendAudio(frame)) {
        this.framesDropped.inc({ reason: "backpressure" });
        this.logger.debug({ sessionId: session.id, channelId }, "dropped audio frame for slow listener");
      }
    }
  }
}
