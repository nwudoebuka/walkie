import { loadEnv } from "@core/config/env";
import { buildServer, type Server } from "@core/di/container";
import { createLogger } from "@core/logging";
import { inMemoryAdapters, testEnv, type InMemoryOverrides, type InMemoryWorld } from "./in-memory-adapters";

export interface TestServer {
  readonly server: Server;
  readonly world: InMemoryWorld;
  readonly baseUrl: string;
  readonly wsUrl: string;
  token(name: string): Promise<{ token: string; userId: string }>;
  close(): Promise<void>;
}

export async function startTestServer(
  overrides: InMemoryOverrides = {},
  env: Parameters<typeof testEnv>[0] = {},
): Promise<TestServer> {
  const adapters = inMemoryAdapters(overrides);
  const parsedEnv = loadEnv(testEnv(env));
  const server = await buildServer(parsedEnv, createLogger("silent"), adapters.factory);
  const address = await server.start();
  const baseUrl = address.replace("0.0.0.0", "127.0.0.1");
  return {
    server,
    world: adapters.world(),
    baseUrl,
    wsUrl: `${baseUrl.replace("http", "ws")}/v1/ws`,
    token: async (name) => {
      const response = await server.app.inject({ method: "POST", url: "/v1/auth/session", payload: { name } });
      const body = response.json<{ token: string; user: { id: string } }>();
      return { token: body.token, userId: body.user.id };
    },
    close: () => server.stop(),
  };
}
