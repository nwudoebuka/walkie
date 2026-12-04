import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodePcm16Wav } from "@modules/transcription";
import { startTestServer, type TestServer } from "../support/harness";
import { waitUntil } from "../support/ws-client";

describe("HTTP API", () => {
  let harness: TestServer;
  let token: string;
  const auth = () => ({ authorization: `Bearer ${token}` });

  beforeAll(async () => {
    harness = await startTestServer();
    token = (await harness.token("Alice")).token;
  });

  afterAll(async () => {
    await harness.close();
  });

  it("reports liveness, readiness and metrics", async () => {
    const { app } = harness.server;
    expect((await app.inject({ url: "/healthz" })).json()).toEqual({ status: "ok" });
    expect((await app.inject({ url: "/readyz" })).json()).toEqual({ status: "ready", checks: { redis: "ok" } });
    expect((await app.inject({ url: "/metrics" })).body).toContain("walkie_active_connections");
  });

  it("issues a guest token and validates the name", async () => {
    const { app } = harness.server;
    const created = await app.inject({ method: "POST", url: "/v1/auth/session", payload: { name: "  Sam  " } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ user: { name: "Sam" } });
    const invalid = await app.inject({ method: "POST", url: "/v1/auth/session", payload: { name: "" } });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({ error: { code: "validation_failed" } });
  });

  it("rejects missing and forged tokens", async () => {
    const { app } = harness.server;
    expect((await app.inject({ url: "/v1/channels" })).statusCode).toBe(401);
    const forged = await app.inject({ url: "/v1/me", headers: { authorization: "Bearer not.a.token" } });
    expect(forged.statusCode).toBe(401);
    expect(forged.json()).toMatchObject({ error: { code: "unauthorized" } });
  });

  it("lists the default channels with live state and creates new ones", async () => {
    const { app } = harness.server;
    const list = await app.inject({ url: "/v1/channels", headers: auth() });
    expect(list.json().channels.map((channel: { id: string }) => channel.id)).toEqual(["general"]);
    expect(list.json().channels[0]).toMatchObject({ onlineCount: 0, speaker: null });

    const created = await app.inject({
      method: "POST",
      url: "/v1/channels",
      headers: auth(),
      payload: { name: "Site B Crew", description: "North gate" },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ channel: { id: "site-b-crew", createdBy: { name: "Alice" } } });

    const duplicate = await app.inject({ method: "POST", url: "/v1/channels", headers: auth(), payload: { name: "site b crew" } });
    expect(duplicate.statusCode).toBe(409);
  });

  it("returns 404 for unknown channels and routes", async () => {
    const { app } = harness.server;
    expect((await app.inject({ url: "/v1/channels/nope", headers: auth() })).statusCode).toBe(404);
    expect((await app.inject({ url: "/v1/nothing-here" })).json()).toMatchObject({ error: { code: "not_found" } });
  });

  it("reports floor state and presence", async () => {
    const { app } = harness.server;
    expect((await app.inject({ url: "/v1/channels/general/floor", headers: auth() })).json()).toEqual({
      channelId: "general",
      speaker: null,
      transmissionId: null,
      grantedAt: null,
    });
    expect((await app.inject({ url: "/v1/channels/general/presence", headers: auth() })).json()).toEqual({
      channelId: "general",
      users: [],
    });
  });

  it("accepts a WAV upload, transcribes it, discards the audio and serves timeline and catch-up", async () => {
    const { app } = harness.server;
    const wav = encodePcm16Wav(new Uint8Array(32_000), 16_000);
    const upload = await app.inject({
      method: "POST",
      url: "/v1/channels/general/transmissions",
      headers: { ...auth(), "content-type": "audio/wav" },
      payload: Buffer.from(wav),
    });
    expect(upload.statusCode).toBe(202);
    const transmissionId = upload.json().transmission.id as string;
    expect(upload.json().transmission).toMatchObject({ status: "transcribing", source: "upload", durationMs: 1_000 });

    await waitUntil(() => harness.world.transmissionMemory.items.get(transmissionId)?.status === "ready");

    const timeline = await app.inject({ url: "/v1/channels/general/transmissions?limit=10", headers: auth() });
    expect(timeline.json().transmissions[0]).toMatchObject({ id: transmissionId, status: "ready" });

    const audio = await app.inject({ url: `/v1/channels/general/transmissions/${transmissionId}/audio`, headers: auth() });
    expect(audio.statusCode).toBe(404);

    const catchUp = await app.inject({ method: "POST", url: "/v1/channels/general/catch-up", headers: auth(), payload: {} });
    expect(catchUp.statusCode).toBe(200);
    expect(catchUp.json()).toMatchObject({ channelId: "general", transmissionCount: 1 });
    expect(catchUp.json().summary).toContain("Alice");
  });

  it("rejects uploads that are not WAV", async () => {
    const { app } = harness.server;
    const response = await app.inject({
      method: "POST",
      url: "/v1/channels/general/transmissions",
      headers: { ...auth(), "content-type": "audio/wav" },
      payload: Buffer.from("definitely not a wav file, but long enough to pass the header length check"),
    });
    expect(response.statusCode).toBe(400);
  });
});

describe("process roles", () => {
  it("serves only health and metrics in the worker role", async () => {
    const harness = await startTestServer({}, { PROCESS_ROLE: "worker" });
    const { app } = harness.server;
    expect((await app.inject({ url: "/readyz" })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/v1/auth/session", payload: { name: "A" } })).statusCode).toBe(404);
    await harness.close();
  });

  it("uses the forwarded client IP for rate limiting when behind a proxy", async () => {
    const harness = await startTestServer({}, { TRUST_PROXY: "true", HTTP_RATE_LIMIT_PER_MINUTE: "2" });
    const { app } = harness.server;
    const call = (ip: string) =>
      app.inject({ url: "/v1/me", headers: { "x-forwarded-for": ip } }).then((response) => response.statusCode);
    expect([await call("1.1.1.1"), await call("1.1.1.1"), await call("1.1.1.1")]).toEqual([401, 401, 429]);
    expect(await call("2.2.2.2")).toBe(401);
    await harness.close();
  });
});
