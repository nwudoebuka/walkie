import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useDependency } from "@core/di/container";
import { sortChannels, type Channel, type NewChannel } from "../../domain/channel";
import { channelRepositoryToken } from "../dependencies";
import { channelKeys } from "../query-keys";

const LIST_REFRESH_MS = 15_000;

export function useChannels() {
  const repository = useDependency(channelRepositoryToken);
  return useQuery({
    queryKey: channelKeys.list(),
    queryFn: () => repository.list(),
    select: sortChannels,
    refetchInterval: LIST_REFRESH_MS,
  });
}

export function useChannel(channelId: string) {
  const repository = useDependency(channelRepositoryToken);
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: channelKeys.detail(channelId),
    queryFn: () => repository.get(channelId),
    placeholderData: () =>
      queryClient.getQueryData<readonly Channel[]>(channelKeys.list())?.find((channel) => channel.id === channelId),
  });
}

export function useCreateChannel() {
  const repository = useDependency(channelRepositoryToken);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (channel: NewChannel) => repository.create(channel),
    onSuccess: (created) => {
      queryClient.setQueryData<readonly Channel[]>(channelKeys.list(), (current) =>
        current === undefined ? [created] : [...current.filter((channel) => channel.id !== created.id), created],
      );
      return queryClient.invalidateQueries({ queryKey: channelKeys.list() });
    },
  });
}

/** Drops a deleted channel from the cache so the list never shows it, even before the next refetch. */
export function forgetChannel(queryClient: QueryClient, channelId: string): void {
  queryClient.setQueryData<readonly Channel[]>(channelKeys.list(), (current) =>
    current?.filter((channel) => channel.id !== channelId),
  );
  queryClient.removeQueries({ queryKey: channelKeys.detail(channelId) });
}

export function useDeleteChannel() {
  const repository = useDependency(channelRepositoryToken);
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => repository.delete(channelId),
    onSuccess: (_result, channelId) => {
      forgetChannel(queryClient, channelId);
    },
  });
}
