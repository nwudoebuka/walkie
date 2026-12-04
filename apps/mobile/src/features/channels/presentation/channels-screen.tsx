import { FlashList } from "@shopify/flash-list";
import { router, Stack } from "expo-router";
import { useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useCurrentUser, useSignOut } from "@features/auth";
import { userMessage } from "@core/errors/app-error";
import { AppText } from "@shared/ui/app-text";
import { Button } from "@shared/ui/button";
import { Screen } from "@shared/ui/screen";
import { StateView } from "@shared/ui/state-view";
import { colors, spacing } from "@shared/ui/tokens";
import type { Channel } from "../domain/channel";
import { ChannelRow } from "./channel-row";
import { CreateChannelForm } from "./create-channel-form";
import { useChannels } from "./hooks/use-channels";

function openChannel(channelId: string): void {
  router.push({ pathname: "/channel/[channelId]", params: { channelId } });
}

export function ChannelsScreen() {
  const user = useCurrentUser();
  const signOut = useSignOut();
  const channels = useChannels();
  const [creating, setCreating] = useState(false);

  const onCreated = (channel: Channel) => {
    setCreating(false);
    openChannel(channel.id);
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: "Channels",
          headerRight: () => <Button label="Sign out" variant="ghost" onPress={signOut} />,
        }}
      />
      {user !== null && (
        <AppText tone="muted">
          Signed in as <AppText variant="bodyStrong">{user.name}</AppText>
        </AppText>
      )}
      {creating ? (
        <CreateChannelForm onCreated={onCreated} onCancel={() => setCreating(false)} />
      ) : (
        <Button label="New channel" variant="secondary" onPress={() => setCreating(true)} />
      )}
      <View style={styles.list}>
        {channels.isPending ? (
          <StateView loading title="Loading channels…" />
        ) : channels.isError ? (
          <StateView
            title="Couldn't load channels"
            message={userMessage(channels.error)}
            actionLabel="Try again"
            onAction={() => void channels.refetch()}
          />
        ) : (
          <FlashList
            data={channels.data}
            keyExtractor={(channel) => channel.id}
            renderItem={({ item }) => <ChannelRow channel={item} onPress={openChannel} />}
            refreshControl={
              <RefreshControl
                tintColor={colors.accent}
                refreshing={channels.isRefetching}
                onRefresh={() => void channels.refetch()}
              />
            }
            ListEmptyComponent={<StateView title="No channels yet" message="Create one to start talking." />}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1, marginTop: spacing.sm },
});
