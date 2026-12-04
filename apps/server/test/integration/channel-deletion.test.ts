import { afterEach, describe, expect, it } from "vitest";
import { encodePcm16Wav } from "@modules/transcription";
import { startTestServer, type TestServer } from "../support/harness";
import { TestClient, waitUntil } from "../support/ws-client";

describe("channel deletion", () => {
  let harness: TestServer;
  const clients: TestClient[] = [];

  const start = async (env: Parameters<typeof startTestServer>[1] = {}) => {
    harness = await startTestServer({}, env);
  };

  const connect = async (token: string): Promise<TestClient> => {
    const client = await TestClient.connect(`${harness.wsUrl}?token=${encodeURIComponent(token)}`);
    clients.push(client);
    await client.waitFor("session.ready");
    return client;
  };

  const createChannel = async (token: string, name: string): Promise<string> => {
    const response = await harness.server.app.inject({
      method: "POST",
      url: "/v1/channels",
      headers: { authorization: `Bearer ${token}` },
      payload: { name },
    });
    return response.json<{ channel: { id: string } }>().channel.id;
  };

  const deleteChannel = (token: string, channelId: string) =>
    harness.server.app.inject({
      method: "DELETE",
      url: `/v1/channels/${channelId}`,
      headers: { authorization: `Bearer ${token}` },
    });

  afterEach(async () => {
    for (const client of clients.splice(0)) {
      client.close();
    }
    await harness.close();
  });

  it("lets only the creator delete, and refuses built-in and unknown channels", async () => {
    await start();
    const alice = (await harness.token("Alice")).token;
    const bob = (await harness.token("Bob")).token;
    const channelId = await createChannel(alice, "Night Shift");

    const byBob = await deleteChannel(bob, channelId);
    expect(byBob.statusCode).toBe(403);
    expect(byBob.json()).toMatchObject({ error: { code: "forbidden" } });
    expect((await deleteChannel(alice, "general")).statusCode).toBe(403);
    expect((await deleteChannel(alice, "no-such-channel")).statusCode).toBe(404);

    expect((await deleteChannel(alice, channelId)).statusCode).toBe(204);
    expect((await deleteChannel(alice, channelId)).statusCode).toBe(404);

    const list = await harness.server.app.inject({ url: "/v1/channels", headers: { authorization: `Bearer ${alice}` } });
    expect(list.json<{ channels: { id: string }[] }>().channels.map((channel) => channel.id)).not.toContain(channelId);
  });

  it("tells members, removes the history, and refuses re-joining", async () => {
    await start();
    const alice = (await harness.token("Alice")).token;
    const bob = (await harness.token("Bob")).token;
    const channelId = await createChannel(alice, "Night Shift");
    await harness.server.app.inject({
      method: "POST",
      url: `/v1/channels/${channelId}/transmissions`,
      headers: { authorization: `Bearer ${alice}`, "content-type": "audio/wav" },
      payload: Buffer.from(encodePcm16Wav(new Uint8Array(32_000), 16_000)),
    });
    await waitUntil(() => [...harness.world.transmissionMemory.items.values()].some((item) => item.channelId === channelId));

    const listener = await connect(bob);
    listener.send({ type: "join", channelId });
    await listener.waitFor("channel.joined");

    expect((await deleteChannel(alice, channelId)).statusCode).toBe(204);

    expect(await listener.waitFor("channel.deleted")).toEqual({ type: "channel.deleted", channelId });
    expect([...harness.world.transmissionMemory.items.values()].some((item) => item.channelId === channelId)).toBe(false);

    listener.send({ type: "join", channelId });
    expect(await listener.waitFor("error")).toMatchObject({ code: "not_found" });
  });

  it("removes members that ignore the deletion on the next heartbeat", async () => {
    await start({ HEARTBEAT_INTERVAL_MS: "1000" });
    const alice = (await harness.token("Alice")).token;
    const channelId = await createChannel(alice, "Night Shift");
    const stubborn = await connect((await harness.token("Bob")).token);
    stubborn.send({ type: "join", channelId });
    await stubborn.waitFor("channel.joined");

    await deleteChannel(alice, channelId);
    await stubborn.waitFor("channel.deleted");

    await waitUntil(() => harness.server.gateway.localSessions(channelId).length === 0, 3_000);
  });
});
