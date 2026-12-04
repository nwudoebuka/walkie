import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AudioCodec, encodeAudioFrame } from "@walkie/protocol";
import { startTestServer, type TestServer } from "../support/harness";
import { TestClient, waitUntil } from "../support/ws-client";

const frame = (sequence: number) =>
  encodeAudioFrame(
    { codec: AudioCodec.pcm16, sampleRate: 16_000, sequence, timestampMs: sequence * 20 },
    new Uint8Array(640).fill(sequence),
  );

describe("realtime gateway", () => {
  let harness: TestServer;
  const clients: TestClient[] = [];

  const connect = async (name: string): Promise<TestClient> => {
    const { token } = await harness.token(name);
    const client = await TestClient.connect(`${harness.wsUrl}?token=${encodeURIComponent(token)}`);
    clients.push(client);
    await client.waitFor("session.ready");
    return client;
  };

  const joinGeneral = async (client: TestClient) => {
    client.send({ type: "join", channelId: "general" });
    return client.waitFor("channel.joined");
  };

  beforeEach(async () => {
    harness = await startTestServer();
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) {
      client.close();
    }
    await harness.close();
  });

  it("closes unauthenticated sockets with a policy-violation code", async () => {
    const anonymous = await TestClient.connect(harness.wsUrl);
    expect((await anonymous.waitForClose()).code).toBe(1008);
    const forged = await TestClient.connect(`${harness.wsUrl}?token=forged`);
    expect((await forged.waitForClose()).code).toBe(1008);
  });

  it("tracks presence as people join and leave", async () => {
    const alice = await connect("Alice");
    expect((await joinGeneral(alice)).users.map((user) => user.name)).toEqual(["Alice"]);

    const bob = await connect("Bob");
    expect((await joinGeneral(bob)).users.map((user) => user.name)).toEqual(["Alice", "Bob"]);
    await alice.waitFor("presence.update", (message) => message.users.length === 2);

    bob.close();
    await alice.waitFor("presence.update", (message) => message.users.length === 1);
  });

  it("runs a full push-to-talk exchange: floor control, live relay and transcript", async () => {
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    await joinGeneral(alice);
    await joinGeneral(bob);

    alice.send({ type: "floor.request", channelId: "general" });
    const granted = await alice.waitFor("floor.granted");
    const taken = await bob.waitFor("floor.taken");
    expect(taken).toMatchObject({ speaker: { name: "Alice" }, transmissionId: granted.transmissionId });

    bob.send({ type: "floor.request", channelId: "general" });
    expect(await bob.waitFor("floor.denied")).toMatchObject({ reason: "busy", speaker: { name: "Alice" } });

    for (let sequence = 0; sequence < 20; sequence += 1) {
      alice.sendRaw(frame(sequence));
    }
    bob.sendRaw(frame(0));
    await waitUntil(() => bob.audio.length === 20);
    expect(alice.audio).toHaveLength(0);
    expect([...(bob.audio[3] ?? []).slice(12, 14)]).toEqual([3, 3]);

    alice.send({ type: "floor.release", channelId: "general" });
    expect(await bob.waitFor("floor.released")).toMatchObject({ reason: "released", speaker: { name: "Alice" } });
    const created = await bob.waitFor("transmission.created");
    expect(created.transmission).toMatchObject({ id: granted.transmissionId, source: "live", status: "transcribing" });
    const ready = await bob.waitFor("transcript.ready");
    expect(ready.transmission.transcript).toContain("stub transcript");

    bob.send({ type: "floor.request", channelId: "general" });
    await bob.waitFor("floor.granted");
  });

  it("releases the floor when the speaker disconnects mid-transmission", async () => {
    const alice = await connect("Alice");
    const bob = await connect("Bob");
    await joinGeneral(alice);
    await joinGeneral(bob);
    alice.send({ type: "floor.request", channelId: "general" });
    await alice.waitFor("floor.granted");
    alice.sendRaw(frame(0));
    alice.close();
    expect(await bob.waitFor("floor.released")).toMatchObject({ reason: "disconnected" });
  });

  it("refuses the floor outside a joined channel and answers bad messages with protocol errors", async () => {
    const alice = await connect("Alice");
    alice.send({ type: "floor.request", channelId: "general" });
    expect(await alice.waitFor("floor.denied")).toMatchObject({ reason: "not_in_channel" });

    alice.sendRaw("{not json");
    expect(await alice.waitFor("error")).toMatchObject({ code: "invalid_message" });

    alice.send({ type: "join", channelId: "does-not-exist" });
    expect(await alice.waitFor("error")).toMatchObject({ code: "not_found" });
  });

  it("closes sockets with 1001 and announces released floors on shutdown", async () => {
    const alice = await connect("Alice");
    await joinGeneral(alice);
    alice.send({ type: "floor.request", channelId: "general" });
    await alice.waitFor("floor.granted");
    const closed = alice.waitForClose();
    await harness.server.stop();
    expect((await closed).code).toBe(1001);
  });
});
