import { useEffect, useState } from "react";
import { useDependency } from "@core/di/container";
import type { PresenceSnapshot } from "../../domain/presence";
import { presenceGatewayToken } from "../dependencies";

const INITIAL: PresenceSnapshot = { joined: false, members: [] };

/** Joins the channel while the calling screen is mounted. */
export function usePresence(channelId: string): PresenceSnapshot {
  const gateway = useDependency(presenceGatewayToken);
  const [snapshot, setSnapshot] = useState<PresenceSnapshot>(INITIAL);
  useEffect(() => gateway.watch(channelId, setSnapshot), [gateway, channelId]);
  return snapshot;
}
