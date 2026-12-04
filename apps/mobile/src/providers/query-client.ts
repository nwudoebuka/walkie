import { QueryClient } from "@tanstack/react-query";
import { AppError } from "@core/errors/app-error";

const MAX_RETRIES = 2;
const NOT_RETRYABLE = new Set(["unauthorized", "forbidden", "not_found", "validation", "conflict", "rate_limited"]);

function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof AppError && NOT_RETRYABLE.has(error.kind)) {
    return false;
  }
  return failureCount < MAX_RETRIES;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetry, staleTime: 10_000 },
      mutations: { retry: false },
    },
  });
}
