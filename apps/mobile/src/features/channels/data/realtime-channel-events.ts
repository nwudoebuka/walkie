import type { RealtimeClient } from "@core/network/realtime-client";
import type { ChannelEvents } from "../domain/channel";

export class RealtimeChannelEvents implements ChannelEvents {
  constructor(private readonly realtime: RealtimeClient) {}

  watchDeleted(channelId: string, onDeleted: () => void): () => void {
    return this.realtime.onMessage((message) => {
      if (message.type === "channel.deleted" && message.channelId === channelId) {
        onDeleted();
      }
    });
  }
}
