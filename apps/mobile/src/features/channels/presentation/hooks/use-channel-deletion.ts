import { useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { useDependency } from "@core/di/container";
import { userMessage } from "@core/errors/app-error";
import { channelEventsToken } from "../dependencies";
import { forgetChannel, useDeleteChannel } from "./use-channels";

export interface ChannelDeletion {
  /** Asks for confirmation, deletes, then leaves the screen. */
  readonly requestDelete: () => void;
  readonly isDeleting: boolean;
}

function leaveChannelScreen(): void {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace("/");
  }
}

/** Deleting this channel, and leaving it when someone else deletes it while you're in it. */
export function useChannelDeletion(channelId: string, channelName: string): ChannelDeletion {
  const channelEvents = useDependency(channelEventsToken);
  const queryClient = useQueryClient();
  const deletion = useDeleteChannel();
  const deletingHere = useRef(false);
  const nameRef = useRef(channelName);
  nameRef.current = channelName;

  useEffect(
    () =>
      channelEvents.watchDeleted(channelId, () => {
        forgetChannel(queryClient, channelId);
        // The deleter's own broadcast can arrive before the HTTP response; that flow navigates on success.
        if (deletingHere.current) {
          return;
        }
        Alert.alert("Channel deleted", `${nameRef.current} was deleted by the person who created it.`, [
          { text: "OK", onPress: leaveChannelScreen },
        ], { cancelable: false });
      }),
    [channelEvents, channelId, queryClient],
  );

  const runDelete = () => {
    deletingHere.current = true;
    deletion.mutate(channelId, {
      onSuccess: leaveChannelScreen,
      onError: (error) => {
        deletingHere.current = false;
        Alert.alert("Couldn't delete the channel", userMessage(error));
      },
    });
  };

  const requestDelete = () => {
    Alert.alert(
      `Delete ${channelName}?`,
      "Everyone in it is sent back to the channel list and its messages are removed. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: runDelete },
      ],
    );
  };

  return { requestDelete, isDeleting: deletion.isPending };
}
