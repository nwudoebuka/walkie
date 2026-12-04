import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { Container, ContainerProvider } from "@core/di/container";

/** Renders a screen with a fake DI container and a fresh query client with retries off. */
export async function renderWithContainer(ui: ReactElement, container: Container) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } },
  });
  const result = await render(
    <ContainerProvider container={container}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </ContainerProvider>,
  );
  return { ...result, queryClient };
}
