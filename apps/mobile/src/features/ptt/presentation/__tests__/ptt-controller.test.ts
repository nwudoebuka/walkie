import { createPttTestRig } from "../../../../test-utils/ptt-test-setup";
import { silentLogger } from "../../../../test-utils/silent-logger";
import { PttController } from "../ptt-controller";

const me = { id: "me", name: "Me" };

function setup() {
  const { realtime, capture, gateway } = createPttTestRig();
  const controller = new PttController(gateway, "general", me.id, silentLogger);
  const detach = controller.attach();
  return { realtime, capture, controller, detach };
}

const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

describe("PttController", () => {
  it("runs a full transmission against the gateway", async () => {
    const { realtime, capture, controller } = setup();
    controller.dispatch({ type: "press" });
    realtime.emit({ type: "floor.granted", channelId: "general", transmissionId: "t1", maxDurationMs: 60_000 });
    await flush();
    expect(controller.getState().kind).toBe("talking");
    expect(capture.recording).toBe(true);

    controller.dispatch({ type: "release" });
    await flush();
    expect(capture.recording).toBe(false);
    realtime.emit({ type: "floor.released", channelId: "general", speaker: me, transmissionId: "t1", reason: "released" });

    expect(controller.getState().kind).toBe("idle");
    expect(realtime.sent).toEqual([
      { type: "floor.request", channelId: "general" },
      { type: "floor.release", channelId: "general" },
    ]);
  });

  it("shows offline when the request can't be sent", () => {
    const { realtime, controller } = setup();
    realtime.online = false;
    controller.dispatch({ type: "press" });
    expect(controller.getState()).toEqual({ kind: "denied", reason: "offline", speaker: null });
  });

  it("gives the floor back when the microphone can't start", async () => {
    const { realtime, capture, controller } = setup();
    capture.failNextStart = true;
    controller.dispatch({ type: "press" });
    realtime.emit({ type: "floor.granted", channelId: "general", transmissionId: "t1", maxDurationMs: 60_000 });
    await flush();

    expect(controller.getState()).toEqual({ kind: "denied", reason: "microphone", speaker: null });
    expect(realtime.sent[realtime.sent.length - 1]).toEqual({ type: "floor.release", channelId: "general" });
  });

  it("releases the floor if the screen goes away mid-transmission", async () => {
    const { realtime, capture, controller, detach } = setup();
    controller.dispatch({ type: "press" });
    realtime.emit({ type: "floor.granted", channelId: "general", transmissionId: "t1", maxDurationMs: 60_000 });
    await flush();
    detach();
    await flush();

    expect(capture.recording).toBe(false);
    expect(realtime.sent[realtime.sent.length - 1]).toEqual({ type: "floor.release", channelId: "general" });
  });

  it("notifies subscribers only on real changes", () => {
    const { controller } = setup();
    const listener = jest.fn();
    controller.subscribe(listener);
    controller.dispatch({ type: "release" });
    controller.dispatch({ type: "press" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
