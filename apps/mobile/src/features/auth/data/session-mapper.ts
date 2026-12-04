import type { CreateSessionResponse } from "@walkie/protocol";
import { z } from "zod";
import type { Session } from "../domain/session";

export function toSession(response: CreateSessionResponse): Session {
  return { token: response.token, expiresAt: new Date(response.expiresAt), user: response.user };
}

const storedSessionSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
  user: z.object({ id: z.string().min(1), name: z.string().min(1) }),
});

export function serializeSession(session: Session): string {
  return JSON.stringify({ token: session.token, expiresAt: session.expiresAt.toISOString(), user: session.user });
}

export function deserializeSession(raw: string): Session | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = storedSessionSchema.safeParse(json);
  return parsed.success ? toSession(parsed.data) : null;
}
