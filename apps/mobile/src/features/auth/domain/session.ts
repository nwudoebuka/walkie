/** A person in the app, as other channel members see them. */
export interface User {
  readonly id: string;
  readonly name: string;
}

/** A signed-in guest session. The token is opaque to the app. */
export interface Session {
  readonly token: string;
  readonly expiresAt: Date;
  readonly user: User;
}

/** Sessions this close to expiry are treated as expired, so a request never starts with a dying token. */
export const SESSION_EXPIRY_MARGIN_MS = 60_000;

export function isSessionUsable(session: Session, now: Date): boolean {
  return session.expiresAt.getTime() - now.getTime() > SESSION_EXPIRY_MARGIN_MS;
}

export const DISPLAY_NAME_MAX_LENGTH = 40;

export type DisplayNameCheck = { readonly ok: true; readonly name: string } | { readonly ok: false; readonly reason: string };

export function checkDisplayName(input: string): DisplayNameCheck {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length === 0) {
    return { ok: false, reason: "Enter a name so others know who's talking." };
  }
  if (name.length > DISPLAY_NAME_MAX_LENGTH) {
    return { ok: false, reason: `Keep it under ${DISPLAY_NAME_MAX_LENGTH} characters.` };
  }
  return { ok: true, name };
}
