import { useMutation } from "@tanstack/react-query";
import { useDependency } from "@core/di/container";
import { catchUpRepositoryToken } from "../dependencies";

/** A mutation rather than a query: each summary is a fresh, paid LLM call the user asks for explicitly. */
export function useCatchUp(channelId: string) {
  const repository = useDependency(catchUpRepositoryToken);
  return useMutation({
    mutationKey: ["catch-up", channelId],
    mutationFn: () => repository.summarize(channelId, null),
  });
}
