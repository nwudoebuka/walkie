export type PubSubHandler = (message: Buffer) => void;

/** Cross-node fan-out. Every node that subscribes to a topic receives every message published to it. */
export interface PubSub {
  publish(topic: string, message: Buffer | string): Promise<void>;
  subscribe(topic: string, handler: PubSubHandler): Promise<void>;
  unsubscribe(topic: string, handler: PubSubHandler): Promise<void>;
  close(): Promise<void>;
}
