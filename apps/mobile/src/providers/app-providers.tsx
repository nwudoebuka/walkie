import { QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useSessionBootstrap } from "@features/auth";
import { ContainerProvider, type Container } from "@core/di/container";
import { createContainer } from "./create-container";
import { createQueryClient } from "./query-client";
import { useAppLifecycle } from "./hooks/use-app-lifecycle";

interface AppProvidersProps {
  readonly children: ReactNode;
  readonly container?: Container;
}

function AppRuntime({ children }: { readonly children: ReactNode }) {
  useSessionBootstrap();
  useAppLifecycle();
  return children;
}

export function AppProviders({ children, container }: AppProvidersProps) {
  const [resolved] = useState(() => container ?? createContainer());
  const [queryClient] = useState(createQueryClient);
  return (
    <SafeAreaProvider>
      <ContainerProvider container={resolved}>
        <QueryClientProvider client={queryClient}>
          <AppRuntime>{children}</AppRuntime>
        </QueryClientProvider>
      </ContainerProvider>
    </SafeAreaProvider>
  );
}
