import { useEffect } from "react";
import { useDependency } from "@core/di/container";
import { authRepositoryToken } from "../dependencies";
import { sessionStore } from "../session-store";

/** Restores the stored session once at launch. */
export function useSessionBootstrap(): void {
  const repository = useDependency(authRepositoryToken);
  useEffect(() => {
    let cancelled = false;
    void repository.restore().then((session) => {
      if (cancelled) {
        return;
      }
      if (session === null) {
        sessionStore.getState().signedOut();
      } else {
        sessionStore.getState().signedIn(session);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [repository]);
}
