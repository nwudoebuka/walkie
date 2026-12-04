import { AudioCodec, decodeAudioFrame, encodeAudioFrame } from "@walkie/protocol";
import { FakeAudioCapture, FakeAudioPlayback } from "../../../../test-utils/fake-audio";
import { FakeRealtimeClient } from "../../../../test-utils/fake-realtime-client";
import { silentLogger } from "../../../../test-utils/silent-logger";
import type { FloorEvent } from "../../domain/floor-gateway";
import { RealtimeFloorGateway } from "../realtime-floor-gateway";

const sam = { id: "sam", name: "Sam" };

function setup() {
  const realtime = new FakeRealtimeClient();
  const capture = new FakeAudioCapture();
  const playback = new FakeAudioPlayback();
  let clock = 1_000;
  const gateway = new RealtimeFloorGateway(realtime, capture, playback, silentLogger, () => clock);
  const events: FloorEvent[] = [];
  const detach = gateway.attach("general", (event) => events.push(event));
  return { realtime, capture, playback, gateway, events, detach, tick: (ms: number) => (clock += ms) };
}

describe("realtime floor gateway", () => {
  it("maps this channel's floor messages and ignores other channels", () => {
    const { realtime, events } = setup();
    realtime.emit({ type: "floor.taken", channelId: "ops", speaker: sam, transmissionId: "x" });
    realtime.emit({ type: "floor.taken", channelId: "general", speaker: sam, transmissionId: "t1" });
    realtime.emit({ type: "floor.released", channelId: "general", speaker: sam, transmissionId: "t1", reason: "released" });
    realtime.emit({ type: "floor.denied", channelId: "general", reason: "busy", speaker: sam });
    realtime.emit({ type: "channel.joined", channelId: "general", users: [sam], speaker: null });

    expect(events).toEqual([
      { type: "floorTaken", speaker: sam },
      { type: "floorReleased", speakerId: "sam" },
      { type: "denied", reason: "busy", speaker: sam },
      { type: "snapshot", speaker: null },
    ]);
  });

  it("sends floor requests and reports when offline", () => {
    const { realtime, gateway } = setup();
    expect(gateway.requestFloor("general")).toBe(true);
    gateway.releaseFloor("general");
    expect(realtime.sent).toEqual([
      { type: "floor.request", channelId: "general" },
      { type: "floor.release", channelId: "general" },
    ]);
    realtime.online = false;
    expect(gateway.requestFloor("general")).toBe(false);
  });

  it("streams the microphone as protocol frames with increasing sequence numbers", async () => {
    const { realtime, capture, gateway, tick } = setup();
    await gateway.startStreaming();
    capture.speak([1, 2]);
    tick(40);
    capture.speak([3]);
    await gateway.stopStreaming();
    capture.speak([4]);

    const frames = realtime.sentBinary.map((bytes) => decodeAudioFrame(bytes));
    expect(frames).toHaveLength(2);
    const [first, second] = frames;
    expect(first?.ok && first.frame.header).toMatchObject({ codec: AudioCodec.pcm16, sampleRate: 16_000, sequence: 0, timestampMs: 0 });
    expect(second?.ok && second.frame.header).toMatchObject({ sequence: 1, timestampMs: 40 });
    expect(second?.ok && Array.from(second.frame.payload)).toEqual([3, 0]);
  });

  it("plays other people's audio and drops malformed frames", () => {
    const { realtime, playback } = setup();
    realtime.emit({ type: "floor.taken", channelId: "general", speaker: sam, transmissionId: "t1" });
    realtime.emitAudio(
      encodeAudioFrame({ codec: AudioCodec.pcm16, sampleRate: 16_000, sequence: 0, timestampMs: 0 }, new Uint8Array([5, 0, 6, 0])),
    );
    realtime.emitAudio(new Uint8Array([1, 2, 3]));

    expect(playback.log).toEqual(["begin"]);
    expect(playback.chunks.map((chunk) => Array.from(chunk.samples))).toEqual([[5, 6]]);
  });

  it("reports a lost connection and stops listening when detached", () => {
    const { realtime, events, detach, playback } = setup();
    realtime.setStatus("reconnecting");
    detach();
    realtime.emit({ type: "floor.taken", channelId: "general", speaker: sam, transmissionId: "t1" });

    expect(events).toEqual([{ type: "connectionLost" }]);
    expect(playback.log).toEqual(["end", "end"]);
  });
});
