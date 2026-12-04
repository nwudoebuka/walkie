import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useDependency } from "@core/di/container";
import { logger } from "@core/logging/logger";
import { authRepositoryToken } from "../dependencies";
import { sessionStore } from "../session-store";

export function useSignOut(): () => void {
  const repository = useDependency(authRepositoryToken);
  const queryClient = useQueryClient();
  return useCallback(() => {
    sessionStore.getState().signedOut();
    queryClient.clear();
    repository.signOut().catch((error: unknown) => logger.warn("could not clear the stored session", { error }));
  }, [repository, queryClient]);
}
