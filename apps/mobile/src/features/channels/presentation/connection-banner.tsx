import { useConnectionStatus } from "@core/network/hooks/use-connection-status";
import { Banner } from "@shared/ui/banner";

export function ConnectionBanner() {
  const status = useConnectionStatus();
  if (status === "open" || status === "idle") {
    return null;
  }
  if (status === "connecting") {
    return <Banner tone="info" message="Connecting…" />;
  }
  if (status === "unauthorized") {
    return <Banner tone="error" message="Your session has ended. Sign in again." />;
  }
  return <Banner tone="warning" message="Connection lost. Reconnecting…" />;
}
