import type { FastifyInstance, FastifyRequest } from "fastify";
import { createSessionRequestSchema, type CreateSessionResponse, type User } from "@walkie/protocol";
import { Unauthorized } from "@core/errors";
import { parseInput } from "@core/http";
import type { AuthService } from "../application/auth-service";

export type RequestAuthenticator = (request: FastifyRequest) => Promise<User>;

export function createRequestAuthenticator(auth: AuthService): RequestAuthenticator {
  return async (request) => {
    const header = request.headers.authorization;
    if (typeof header !== "string" || !header.startsWith("Bearer ")) {
      throw new Unauthorized("Missing bearer token");
    }
    return auth.authenticate(header.slice("Bearer ".length).trim());
  };
}

export function registerAuthRoutes(
  app: FastifyInstance,
  auth: AuthService,
  authenticate: RequestAuthenticator,
): void {
  app.post("/v1/auth/session", async (request, reply) => {
    const body = parseInput(createSessionRequestSchema, request.body, "body");
    const session = await auth.createGuestSession(body.name);
    const response: CreateSessionResponse = {
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      user: session.user,
    };
    return reply.status(201).send(response);
  });

  app.get("/v1/me", async (request) => ({ user: await authenticate(request) }));
}
