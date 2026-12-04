import { FakeRealtimeClient } from "../../../../test-utils/fake-realtime-client";
import { RealtimeChannelEvents } from "../realtime-channel-events";

describe("RealtimeChannelEvents", () => {
  it("reports deletion of the watched channel only, until unsubscribed", () => {
    const realtime = new FakeRealtimeClient();
    const onDeleted = jest.fn();
    const stop = new RealtimeChannelEvents(realtime).watchDeleted("crew", onDeleted);

    realtime.emit({ type: "channel.deleted", channelId: "other" });
    realtime.emit({ type: "channel.left", channelId: "crew" });
    expect(onDeleted).not.toHaveBeenCalled();

    realtime.emit({ type: "channel.deleted", channelId: "crew" });
    expect(onDeleted).toHaveBeenCalledTimes(1);

    stop();
    realtime.emit({ type: "channel.deleted", channelId: "crew" });
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
});
