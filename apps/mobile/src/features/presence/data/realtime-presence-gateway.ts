import type { RealtimeClient } from "@core/network/realtime-client";
import type { PresenceGateway, PresenceSnapshot } from "../domain/presence";

export class RealtimePresenceGateway implements PresenceGateway {
  constructor(private readonly realtime: RealtimeClient) {}

  watch(channelId: string, onChange: (snapshot: PresenceSnapshot) => void) {
    let snapshot: PresenceSnapshot = { joined: false, members: [] };
    const emit = (next: PresenceSnapshot) => {
      snapshot = next;
      onChange(next);
    };
    const join = () => this.realtime.send({ type: "join", channelId });

    const stopMessages = this.realtime.onMessage((message) => {
      switch (message.type) {
        case "session.ready":
          join();
          return;
        case "channel.joined":
          if (message.channelId === channelId) {
            emit({ joined: true, members: message.users });
          }
          return;
        case "presence.update":
          if (message.channelId === channelId) {
            emit({ joined: snapshot.joined, members: message.users });
          }
          return;
        case "channel.left":
          if (message.channelId === channelId) {
            emit({ joined: false, members: [] });
          }
          return;
        default:
          return;
      }
    });
    const stopStatus = this.realtime.onStatus((status) => {
      if (status !== "open" && snapshot.joined) {
        emit({ joined: false, members: snapshot.members });
      }
    });

    join();
    return () => {
      stopMessages();
      stopStatus();
      this.realtime.send({ type: "leave", channelId });
    };
  }
}
