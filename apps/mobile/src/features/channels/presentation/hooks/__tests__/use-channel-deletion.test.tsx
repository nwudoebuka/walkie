import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Alert, type AlertButton } from "react-native";
import { Container, ContainerProvider } from "@core/di/container";
import { AppError } from "@core/errors/app-error";
import type { Channel, ChannelEvents, ChannelRepository } from "../../../domain/channel";
import { channelEventsToken, channelRepositoryToken } from "../../dependencies";
import { channelKeys } from "../../query-keys";
import { useChannelDeletion } from "../use-channel-deletion";

jest.mock("expo-router", () => ({ router: { canGoBack: jest.fn(() => true), back: jest.fn(), replace: jest.fn() } }));

const crew: Channel = { id: "crew", name: "Crew", description: null, onlineCount: 2, speaker: null, createdById: "u1" };
const general: Channel = { ...crew, id: "general", name: "General", createdById: null };

class FakeChannelEvents implements ChannelEvents {
  private readonly listeners = new Map<string, () => void>();

  watchDeleted(channelId: string, onDeleted: () => void) {
    this.listeners.set(channelId, onDeleted);
    return () => {
      this.listeners.delete(channelId);
    };
  }

  deleted(channelId: string): void {
    this.listeners.get(channelId)?.();
  }
}

function alertButton(call: number, text: string): AlertButton | undefined {
  const buttons = jest.mocked(Alert.alert).mock.calls[call]?.[2];
  return buttons?.find((button) => button.text === text);
}

async function setup(deleteImpl: () => Promise<void> = async () => undefined) {
  const repository: ChannelRepository = {
    list: jest.fn(async () => [crew, general]),
    get: jest.fn(async () => crew),
    create: jest.fn(),
    delete: jest.fn(deleteImpl),
  };
  const events = new FakeChannelEvents();
  const container = new Container().bind(channelRepositoryToken, repository).bind(channelEventsToken, events);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
  queryClient.setQueryData(channelKeys.list(), [crew, general]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ContainerProvider container={container}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ContainerProvider>
  );
  const hook = await renderHook(() => useChannelDeletion("crew", "Crew"), { wrapper });
  const cachedIds = () => queryClient.getQueryData<Channel[]>(channelKeys.list())?.map((channel) => channel.id);
  return { hook, repository, events, cachedIds };
}

describe("useChannelDeletion", () => {
  beforeEach(() => {
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("deletes only after confirmation, drops the channel from the list and leaves", async () => {
    const { hook, repository, cachedIds } = await setup();

    await act(async () => hook.result.current.requestDelete());
    expect(repository.delete).not.toHaveBeenCalled();

    await act(async () => alertButton(0, "Delete")?.onPress?.());

    expect(repository.delete).toHaveBeenCalledWith("crew");
    expect(cachedIds()).toEqual(["general"]);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the user cancels", async () => {
    const { hook, repository } = await setup();

    await act(async () => hook.result.current.requestDelete());
    await act(async () => alertButton(0, "Cancel")?.onPress?.());

    expect(repository.delete).not.toHaveBeenCalled();
  });

  it("explains a refused delete and stays on the channel", async () => {
    const { hook, cachedIds } = await setup(async () => {
      throw new AppError("forbidden", "Only the creator", 403);
    });

    await act(async () => hook.result.current.requestDelete());
    await act(async () => alertButton(0, "Delete")?.onPress?.());

    expect(jest.mocked(Alert.alert).mock.calls[1]?.slice(0, 2)).toEqual([
      "Couldn't delete the channel",
      "You don't have permission to do that.",
    ]);
    expect(cachedIds()).toEqual(["crew", "general"]);
    expect(router.back).not.toHaveBeenCalled();
  });

  it("tells a member when someone else deletes the channel, then leaves", async () => {
    const { events, cachedIds } = await setup();

    await act(async () => events.deleted("crew"));

    expect(jest.mocked(Alert.alert).mock.calls[0]?.[0]).toBe("Channel deleted");
    expect(cachedIds()).toEqual(["general"]);
    await act(async () => alertButton(0, "OK")?.onPress?.());
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it("doesn't alert the deleter when their own broadcast arrives first", async () => {
    let finish: () => void = () => undefined;
    const { hook, events } = await setup(() => new Promise<void>((resolve) => (finish = resolve)));

    await act(async () => hook.result.current.requestDelete());
    await act(async () => alertButton(0, "Delete")?.onPress?.());
    await act(async () => events.deleted("crew"));
    await act(async () => finish());

    expect(jest.mocked(Alert.alert)).toHaveBeenCalledTimes(1);
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});
