import type { Session } from "./session";

/** Creates, persists and clears the guest session. */
export interface AuthRepository {
  signIn(name: string): Promise<Session>;
  restore(): Promise<Session | null>;
  signOut(): Promise<void>;
}
