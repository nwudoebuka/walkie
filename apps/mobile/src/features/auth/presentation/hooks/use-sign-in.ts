import { useMutation } from "@tanstack/react-query";
import { useDependency } from "@core/di/container";
import { authRepositoryToken } from "../dependencies";
import { sessionStore } from "../session-store";

export function useSignIn() {
  const repository = useDependency(authRepositoryToken);
  return useMutation({
    mutationFn: (name: string) => repository.signIn(name),
    onSuccess: (session) => sessionStore.getState().signedIn(session),
  });
}
