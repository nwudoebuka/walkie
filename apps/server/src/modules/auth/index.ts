import type { FastifyInstance } from "fastify";
import { AuthService } from "./application/auth-service";
import type { TokenService } from "./ports/token-service";
import { createRequestAuthenticator, registerAuthRoutes, type RequestAuthenticator } from "./transport/auth-routes";

export { AuthService } from "./application/auth-service";
export { JoseTokenService } from "./infrastructure/jose-token-service";
export type { TokenService } from "./ports/token-service";
export type { AuthUser } from "./domain/user";
export type { RequestAuthenticator } from "./transport/auth-routes";

export interface AuthModule {
  readonly service: AuthService;
  readonly authenticateRequest: RequestAuthenticator;
  register(app: FastifyInstance): void;
}

export function createAuthModule(tokens: TokenService): AuthModule {
  const service = new AuthService(tokens);
  const authenticateRequest = createRequestAuthenticator(service);
  return {
    service,
    authenticateRequest,
    register: (app) => {
      registerAuthRoutes(app, service, authenticateRequest);
    },
  };
}
