import { currentSpeakerId, IDLE, transition, type PttEvent, type PttState } from "../ptt-machine";

const SELF = "me";
const sam = { id: "sam", name: "Sam" };

function run(events: readonly PttEvent[], from: PttState = IDLE) {
  return events.reduce(
    (acc, event) => {
      const next = transition(acc.state, event, SELF);
      return { state: next.state, effects: [...acc.effects, ...next.effects] };
    },
    { state: from, effects: [] as string[] },
  );
}

describe("push-to-talk machine", () => {
  it("requests, talks and releases", () => {
    const pressed = run([{ type: "press" }]);
    expect(pressed.state).toEqual({ kind: "requesting", releaseQueued: false });
    expect(pressed.effects).toEqual(["requestFloor"]);

    const talking = run([{ type: "granted", transmissionId: "t1", maxDurationMs: 60_000 }], pressed.state);
    expect(talking.state).toEqual({ kind: "talking", transmissionId: "t1", maxDurationMs: 60_000 });
    expect(talking.effects).toEqual(["startStreaming"]);

    const released = run([{ type: "release" }], talking.state);
    expect(released.state).toEqual({ kind: "releasing" });
    expect(released.effects).toEqual(["stopStreaming", "releaseFloor"]);

    expect(run([{ type: "floorReleased", speakerId: SELF }], released.state).state).toEqual(IDLE);
  });

  it("gives the floor straight back when released before the grant arrives", () => {
    const result = run([
      { type: "press" },
      { type: "release" },
      { type: "granted", transmissionId: "t1", maxDurationMs: 60_000 },
    ]);
    expect(result.state).toEqual({ kind: "releasing" });
    expect(result.effects).toEqual(["requestFloor", "releaseFloor"]);
  });

  it("shows who holds the floor when denied, then falls back to listening", () => {
    const denied = run([{ type: "press" }, { type: "denied", reason: "busy", speaker: sam }]);
    expect(denied.state).toEqual({ kind: "denied", reason: "busy", speaker: sam });
    expect(run([{ type: "deniedTimeout" }], denied.state).state).toEqual({ kind: "listening", speaker: sam });
  });

  it("listens to others and denies locally while they talk", () => {
    const listening = run([{ type: "floorTaken", speaker: sam }]);
    expect(listening.state).toEqual({ kind: "listening", speaker: sam });

    const pressed = run([{ type: "press" }], listening.state);
    expect(pressed.state).toEqual({ kind: "denied", reason: "busy", speaker: sam });
    expect(pressed.effects).toEqual([]);

    expect(run([{ type: "floorReleased", speakerId: "sam" }], listening.state).state).toEqual(IDLE);
  });

  it("ignores our own floor.taken broadcast while talking", () => {
    const talking = run([{ type: "press" }, { type: "granted", transmissionId: "t1", maxDurationMs: 1 }]);
    const after = run([{ type: "floorTaken", speaker: { id: SELF, name: "Me" } }], talking.state);
    expect(after.state).toBe(talking.state);
  });

  it("stops streaming when the server ends our turn", () => {
    const talking = run([{ type: "press" }, { type: "granted", transmissionId: "t1", maxDurationMs: 1 }]);
    const ended = run([{ type: "floorReleased", speakerId: SELF }], talking.state);
    expect(ended.state).toEqual(IDLE);
    expect(ended.effects).toEqual(["stopStreaming"]);
  });

  it("does not treat someone else's release as the end of our turn", () => {
    const talking = run([{ type: "press" }, { type: "granted", transmissionId: "t1", maxDurationMs: 1 }]);
    expect(run([{ type: "floorReleased", speakerId: "sam" }], talking.state).state).toBe(talking.state);
  });

  it("releases the floor when the microphone fails", () => {
    const talking = run([{ type: "press" }, { type: "granted", transmissionId: "t1", maxDurationMs: 1 }]);
    const failed = run([{ type: "captureFailed" }], talking.state);
    expect(failed.state).toEqual({ kind: "denied", reason: "microphone", speaker: null });
    expect(failed.effects).toEqual(["stopStreaming", "releaseFloor"]);
  });

  it("resets on connection loss and stops the mic if talking", () => {
    const talking = run([{ type: "press" }, { type: "granted", transmissionId: "t1", maxDurationMs: 1 }]);
    const lost = run([{ type: "connectionLost" }], talking.state);
    expect(lost.state).toEqual(IDLE);
    expect(lost.effects).toEqual(["stopStreaming"]);
  });

  it("recovers from a stuck release", () => {
    expect(run([{ type: "releaseTimeout" }], { kind: "releasing" }).state).toEqual(IDLE);
  });

  it("applies the join snapshot", () => {
    expect(run([{ type: "snapshot", speaker: sam }]).state).toEqual({ kind: "listening", speaker: sam });
    expect(run([{ type: "snapshot", speaker: null }], { kind: "listening", speaker: sam }).state).toEqual(IDLE);
  });

  it("lets the user retry after a microphone or offline block", () => {
    const blocked = run([{ type: "blocked", reason: "microphone" }]);
    expect(blocked.state).toEqual({ kind: "denied", reason: "microphone", speaker: null });
    expect(run([{ type: "press" }], blocked.state).effects).toEqual(["requestFloor"]);
  });

  it("reports the current speaker", () => {
    expect(currentSpeakerId({ kind: "talking", transmissionId: "t", maxDurationMs: 1 }, SELF)).toBe(SELF);
    expect(currentSpeakerId({ kind: "listening", speaker: sam }, SELF)).toBe("sam");
    expect(currentSpeakerId(IDLE, SELF)).toBeNull();
  });
});
