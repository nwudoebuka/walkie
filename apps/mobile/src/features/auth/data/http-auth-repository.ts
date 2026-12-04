import { createSessionResponseSchema } from "@walkie/protocol";
import type { HttpClient } from "@core/network/http-client";
import type { Logger } from "@core/logging/logger";
import type { AuthRepository } from "../domain/auth-repository";
import { isSessionUsable, type Session } from "../domain/session";
import type { SessionStorage } from "./secure-session-storage";
import { deserializeSession, serializeSession, toSession } from "./session-mapper";

export class HttpAuthRepository implements AuthRepository {
  constructor(
    private readonly http: HttpClient,
    private readonly storage: SessionStorage,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async signIn(name: string): Promise<Session> {
    const response = await this.http.post("/v1/auth/session", { name }, createSessionResponseSchema);
    const session = toSession(response);
    await this.storage.write(serializeSession(session));
    return session;
  }

  async restore(): Promise<Session | null> {
    let raw: string | null;
    try {
      raw = await this.storage.read();
    } catch (error) {
      this.logger.warn("could not read the stored session", { error });
      return null;
    }
    const session = raw === null ? null : deserializeSession(raw);
    if (session === null || !isSessionUsable(session, this.now())) {
      if (raw !== null) {
        await this.storage.clear();
      }
      return null;
    }
    return session;
  }

  async signOut(): Promise<void> {
    await this.storage.clear();
  }
}
