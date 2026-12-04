import { jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { Unauthorized } from "@core/errors";
import type { AuthUser } from "../domain/user";
import type { IssuedToken, TokenService } from "../ports/token-service";

const ISSUER = "walkie";
const ALGORITHM = "HS256";

const claimsSchema = z.object({
  sub: z.string().min(1),
  name: z.string().min(1).max(40),
});

export class JoseTokenService implements TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly ttlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  async issue(user: AuthUser): Promise<IssuedToken> {
    const expiresAt = new Date(Date.now() + this.ttlSeconds * 1000);
    const token = await new SignJWT({ name: user.name })
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(user.id)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, expiresAt };
  }

  async verify(token: string): Promise<AuthUser> {
    try {
      const { payload } = await jwtVerify(token, this.key, { issuer: ISSUER, algorithms: [ALGORITHM] });
      const claims = claimsSchema.parse(payload);
      return { id: claims.sub, name: claims.name };
    } catch {
      throw new Unauthorized("Invalid or expired token");
    }
  }
}
