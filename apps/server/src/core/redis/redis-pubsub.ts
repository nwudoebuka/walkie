import type { Redis } from "ioredis";
import type { Logger } from "@core/logging";
import type { PubSub, PubSubHandler } from "./pubsub";

export class RedisPubSub implements PubSub {
  private readonly handlers = new Map<string, Set<PubSubHandler>>();

  constructor(
    private readonly publisher: Redis,
    private readonly subscriber: Redis,
    private readonly logger: Logger,
  ) {
    this.subscriber.on("messageBuffer", (channel: Buffer, message: Buffer) => {
      this.deliver(channel.toString(), message);
    });
  }

  async publish(topic: string, message: Buffer | string): Promise<void> {
    await this.publisher.publish(topic, message);
  }

  async subscribe(topic: string, handler: PubSubHandler): Promise<void> {
    const existing = this.handlers.get(topic);
    if (existing !== undefined) {
      existing.add(handler);
      return;
    }
    this.handlers.set(topic, new Set([handler]));
    await this.subscriber.subscribe(topic);
  }

  async unsubscribe(topic: string, handler: PubSubHandler): Promise<void> {
    const existing = this.handlers.get(topic);
    if (existing === undefined) {
      return;
    }
    existing.delete(handler);
    if (existing.size > 0) {
      return;
    }
    this.handlers.delete(topic);
    await this.subscriber.unsubscribe(topic);
  }

  async close(): Promise<void> {
    this.handlers.clear();
    await this.subscriber.unsubscribe();
  }

  private deliver(topic: string, message: Buffer): void {
    for (const handler of this.handlers.get(topic) ?? []) {
      try {
        handler(message);
      } catch (error) {
        this.logger.error({ err: error, topic }, "pubsub handler failed");
      }
    }
  }
}
