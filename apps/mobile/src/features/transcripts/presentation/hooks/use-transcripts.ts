import { useInfiniteQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useDependency } from "@core/di/container";
import { upsertTransmission, type Transmission, type TransmissionPage } from "../../domain/transmission";
import { transcriptEventsToken, transcriptRepositoryToken } from "../dependencies";
import { transcriptKeys } from "../query-keys";

type TranscriptPages = InfiniteData<TransmissionPage, string | null>;

/** Transcript history from HTTP, kept live by pushing socket events straight into the query cache. */
export function useTranscripts(channelId: string) {
  const repository = useDependency(transcriptRepositoryToken);
  const events = useDependency(transcriptEventsToken);
  const queryClient = useQueryClient();
  const queryKey = transcriptKeys.channel(channelId);

  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => repository.list(channelId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextBefore,
  });

  useEffect(
    () =>
      events.subscribe(channelId, (transmission: Transmission) => {
        queryClient.setQueryData<TranscriptPages>(transcriptKeys.channel(channelId), (current) =>
          current === undefined
            ? current
            : { ...current, pages: [...upsertTransmission(current.pages, transmission)] },
        );
      }),
    [events, channelId, queryClient],
  );

  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  return { ...query, items };
}
