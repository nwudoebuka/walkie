import { createStore, useStore } from "zustand";
import type { Session, User } from "../domain/session";

export type SessionState =
  | { readonly status: "restoring" }
  | { readonly status: "signedOut" }
  | { readonly status: "signedIn"; readonly session: Session };

interface SessionStore {
  readonly state: SessionState;
  signedIn(session: Session): void;
  signedOut(): void;
}

/** App-wide session state. A vanilla store, so the HTTP client and socket can read the token outside React. */
export const sessionStore = createStore<SessionStore>((set) => ({
  state: { status: "restoring" },
  signedIn: (session) => set({ state: { status: "signedIn", session } }),
  signedOut: () => set({ state: { status: "signedOut" } }),
}));

export function currentToken(): string | null {
  const { state } = sessionStore.getState();
  return state.status === "signedIn" ? state.session.token : null;
}

export function useSessionState(): SessionState {
  return useStore(sessionStore, (store) => store.state);
}

export function useCurrentUser(): User | null {
  return useStore(sessionStore, (store) => (store.state.status === "signedIn" ? store.state.session.user : null));
}
