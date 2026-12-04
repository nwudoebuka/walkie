import type { AuthUser } from "../domain/user";

export interface IssuedToken {
  readonly token: string;
  readonly expiresAt: Date;
}

/** Issues and verifies bearer tokens. `verify` throws `Unauthorized` for anything invalid or expired. */
export interface TokenService {
  issue(user: AuthUser): Promise<IssuedToken>;
  verify(token: string): Promise<AuthUser>;
}
