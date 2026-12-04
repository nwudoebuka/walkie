import { useLocalSearchParams } from "expo-router";
import { ChannelRouteScreen } from "@features/channels";

export default function ChannelRoute() {
  const { channelId } = useLocalSearchParams<{ channelId: string }>();
  return <ChannelRouteScreen channelId={channelId} />;
}
