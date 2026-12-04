import { useCallback, useSyncExternalStore } from "react";
import { realtimeClientToken } from "@core/di/core-tokens";
import { useDependency } from "@core/di/container";
import type { ConnectionStatus } from "../realtime-client";

export function useConnectionStatus(): ConnectionStatus {
  const realtime = useDependency(realtimeClientToken);
  const subscribe = useCallback((onChange: () => void) => realtime.onStatus(onChange), [realtime]);
  return useSyncExternalStore(subscribe, realtime.status, realtime.status);
}
