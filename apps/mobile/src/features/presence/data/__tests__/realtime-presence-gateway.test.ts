import { FakeRealtimeClient } from "../../../../test-utils/fake-realtime-client";
import type { PresenceSnapshot } from "../../domain/presence";
import { RealtimePresenceGateway } from "../realtime-presence-gateway";

const sam = { id: "sam", name: "Sam" };
const ana = { id: "ana", name: "Ana" };

describe("RealtimePresenceGateway", () => {
  it("joins, tracks members, re-joins after reconnect and leaves on unsubscribe", () => {
    const realtime = new FakeRealtimeClient();
    const snapshots: PresenceSnapshot[] = [];
    const stop = new RealtimePresenceGateway(realtime).watch("general", (snapshot) => snapshots.push(snapshot));

    realtime.emit({ type: "channel.joined", channelId: "general", users: [sam], speaker: null });
    realtime.emit({ type: "presence.update", channelId: "ops", users: [] });
    realtime.emit({ type: "presence.update", channelId: "general", users: [sam, ana] });
    realtime.setStatus("reconnecting");
    realtime.emit({ type: "session.ready", sessionId: "s2", user: sam });
    stop();

    expect(snapshots).toEqual([
      { joined: true, members: [sam] },
      { joined: true, members: [sam, ana] },
      { joined: false, members: [sam, ana] },
    ]);
    expect(realtime.sent).toEqual([
      { type: "join", channelId: "general" },
      { type: "join", channelId: "general" },
      { type: "leave", channelId: "general" },
    ]);
  });
});
