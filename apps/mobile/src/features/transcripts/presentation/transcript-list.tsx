import { FlashList } from "@shopify/flash-list";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { userMessage } from "@core/errors/app-error";
import { StateView } from "@shared/ui/state-view";
import { colors, spacing } from "@shared/ui/tokens";
import { TranscriptItem } from "./transcript-item";
import { useTranscripts } from "./hooks/use-transcripts";

interface TranscriptListProps {
  readonly channelId: string;
  readonly selfId: string;
}

export function TranscriptList({ channelId, selfId }: TranscriptListProps) {
  const transcripts = useTranscripts(channelId);

  if (transcripts.isPending) {
    return <StateView loading title="Loading messages…" />;
  }
  if (transcripts.isError) {
    return (
      <StateView
        title="Couldn't load messages"
        message={userMessage(transcripts.error)}
        actionLabel="Try again"
        onAction={() => void transcripts.refetch()}
      />
    );
  }

  return (
    <FlashList
      data={transcripts.items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => <TranscriptItem transmission={item} isOwn={item.speaker.id === selfId} />}
      onEndReached={() => {
        if (transcripts.hasNextPage && !transcripts.isFetchingNextPage) {
          void transcripts.fetchNextPage();
        }
      }}
      onEndReachedThreshold={0.5}
      ListEmptyComponent={
        <StateView title="It's quiet here" message="Hold the button to send the first message. It'll show up here as text." />
      }
      ListFooterComponent={
        transcripts.isFetchingNextPage ? (
          <View style={styles.footer}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: { paddingVertical: spacing.md },
});
