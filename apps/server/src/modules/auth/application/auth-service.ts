import { normaliseDisplayName, type AuthUser } from "../domain/user";
import type { IssuedToken, TokenService } from "../ports/token-service";

interface GuestSession extends IssuedToken {
  readonly user: AuthUser;
}

export class AuthService {
  constructor(
    private readonly tokens: TokenService,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  async createGuestSession(name: string): Promise<GuestSession> {
    const user: AuthUser = { id: this.newId(), name: normaliseDisplayName(name) };
    const issued = await this.tokens.issue(user);
    return { ...issued, user };
  }

  async authenticate(token: string): Promise<AuthUser> {
    return this.tokens.verify(token);
  }
}
