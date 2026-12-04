import { useCurrentUser } from "@features/auth";
import { StateView } from "@shared/ui/state-view";
import { checkChannelId } from "../domain/channel";
import { ChannelScreen } from "./channel-screen";

interface ChannelRouteScreenProps {
  readonly channelId: string | undefined;
}

/** Validates the route param and the session before rendering the channel. */
export function ChannelRouteScreen({ channelId }: ChannelRouteScreenProps) {
  const user = useCurrentUser();
  if (channelId === undefined || !checkChannelId(channelId)) {
    return <StateView title="Channel not found" message="That link doesn't point to a channel." />;
  }
  if (user === null) {
    return <StateView loading title="Signing in…" />;
  }
  return <ChannelScreen key={channelId} channelId={channelId} selfId={user.id} />;
}
