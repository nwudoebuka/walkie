import { Stack } from "expo-router";
import { useKeepAwake } from "expo-keep-awake";
import { StyleSheet, View } from "react-native";
import { CatchUpCard } from "@features/catch-up";
import { PresenceBar, usePresence } from "@features/presence";
import { currentSpeakerId, PttPanel, usePushToTalk } from "@features/ptt";
import { TranscriptList } from "@features/transcripts";
import { Button } from "@shared/ui/button";
import { Screen } from "@shared/ui/screen";
import { spacing } from "@shared/ui/tokens";
import { canDeleteChannel } from "../domain/channel";
import { ConnectionBanner } from "./connection-banner";
import { useChannelDeletion } from "./hooks/use-channel-deletion";
import { useChannel } from "./hooks/use-channels";

interface ChannelScreenProps {
  readonly channelId: string;
  readonly selfId: string;
}

/** One channel: who's here, the transcript feed, the AI catch-up and the talk button. */
export function ChannelScreen({ channelId, selfId }: ChannelScreenProps) {
  useKeepAwake();
  const channel = useChannel(channelId);
  const presence = usePresence(channelId);
  const ptt = usePushToTalk(channelId, selfId);
  const name = channel.data?.name ?? channelId;
  const deletion = useChannelDeletion(channelId, name);
  const deletable = channel.data !== undefined && canDeleteChannel(channel.data, selfId);

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: name,
          ...(deletable && {
            headerRight: () => (
              <Button
                label="Delete"
                variant="ghost"
                loading={deletion.isDeleting}
                onPress={deletion.requestDelete}
                accessibilityHint="Deletes this channel for everyone"
              />
            ),
          }),
        }}
      />
      <ConnectionBanner />
      <PresenceBar members={presence.members} selfId={selfId} speakerId={currentSpeakerId(ptt.state, selfId)} />
      <CatchUpCard channelId={channelId} />
      <View style={styles.feed}>
        <TranscriptList channelId={channelId} selfId={selfId} />
      </View>
      <PttPanel ptt={ptt} ready={presence.joined} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  feed: { flex: 1, marginHorizontal: -spacing.xs },
});
