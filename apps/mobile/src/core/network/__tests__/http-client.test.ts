import { z } from "zod";
import { AppError } from "@core/errors/app-error";
import { createHttpClient } from "../http-client";

const schema = z.object({ ok: z.boolean() });

function respond(status: number, body: unknown) {
  return jest.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));
}

function client(fetchImpl: typeof fetch, token: string | null = "secret-token") {
  const onUnauthorized = jest.fn();
  return {
    onUnauthorized,
    http: createHttpClient({ baseUrl: "https://api.test", getToken: () => token, onUnauthorized, fetchImpl }),
  };
}

describe("http client", () => {
  it("sends the bearer token and parses the response", async () => {
    const fetchImpl = respond(200, { ok: true });
    const { http } = client(fetchImpl);

    await expect(http.post("/v1/things", { a: 1 }, schema)).resolves.toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.test/v1/things");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer secret-token");
  });

  it("omits the authorization header without a session", async () => {
    const fetchImpl = respond(200, { ok: true });
    await client(fetchImpl, null).http.get("/v1/me", schema);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it("maps server errors and reports 401s", async () => {
    const { http, onUnauthorized } = client(
      respond(401, { error: { code: "unauthorized", message: "Token expired", requestId: "r1" } }),
    );
    const error: unknown = await http.get("/v1/me", schema).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ kind: "unauthorized", status: 401, message: "Token expired" });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("sends DELETE and accepts an empty 204 response", async () => {
    const fetchImpl = respond(204, undefined);
    await expect(client(fetchImpl).http.delete("/v1/channels/crew")).resolves.toBeUndefined();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.test/v1/channels/crew");
    expect(init.method).toBe("DELETE");
  });

  it("maps 403 to forbidden without ending the session", async () => {
    const { http, onUnauthorized } = client(
      respond(403, { error: { code: "forbidden", message: "Only the creator", requestId: "r1" } }),
    );
    await expect(http.delete("/v1/channels/crew")).rejects.toMatchObject({ kind: "forbidden", status: 403 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("maps rate limiting", async () => {
    const { http } = client(respond(429, undefined));
    await expect(http.get("/x", schema)).rejects.toMatchObject({ kind: "rate_limited" });
  });

  it("rejects responses that don't match the schema", async () => {
    const { http } = client(respond(200, { ok: "yes" }));
    await expect(http.get("/x", schema)).rejects.toMatchObject({ kind: "server" });
  });

  it("maps network failures", async () => {
    const fetchImpl = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
    await expect(client(fetchImpl).http.get("/x", schema)).rejects.toMatchObject({ kind: "network" });
  });
});
