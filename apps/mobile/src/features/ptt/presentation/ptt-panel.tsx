import * as Linking from "expo-linking";
import { StyleSheet, View } from "react-native";
import { formatDuration } from "@shared/lib/format";
import { AppText } from "@shared/ui/app-text";
import { Banner } from "@shared/ui/banner";
import { spacing } from "@shared/ui/tokens";
import { describePttState } from "./ptt-labels";
import { PttButton } from "./ptt-button";
import { useElapsed } from "./hooks/use-elapsed";
import type { PushToTalk } from "./hooks/use-push-to-talk";

interface PttPanelProps {
  readonly ptt: PushToTalk;
  readonly ready: boolean;
}

/** The push-to-talk area of a channel: status, timer, microphone permission and the big button. */
export function PttPanel({ ptt, ready }: PttPanelProps) {
  const label = describePttState(ptt.state);
  const talking = ptt.state.kind === "talking";
  const elapsed = useElapsed(talking);
  const limit = ptt.state.kind === "talking" ? ptt.state.maxDurationMs : 0;

  return (
    <View style={styles.container}>
      {ptt.microphone === "denied" && (
        <Banner
          tone="warning"
          message="Microphone access is off. Turn it on to talk."
          actionLabel="Settings"
          onAction={() => void Linking.openSettings()}
        />
      )}
      <View style={styles.status} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <AppText variant="bodyStrong" tone={talking ? "accent" : ptt.state.kind === "listening" ? "listening" : "default"}>
          {ready ? label.title : "Joining channel…"}
        </AppText>
        <AppText variant="caption" tone="muted">
          {talking ? `${formatDuration(elapsed)} / ${formatDuration(limit)}` : label.hint}
        </AppText>
      </View>
      <PttButton
        state={ptt.state}
        label={label.title}
        hint={label.hint}
        disabled={!ready}
        onPressIn={ptt.press}
        onPressOut={ptt.release}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingVertical: spacing.sm },
  status: { alignItems: "center", gap: spacing.xxs },
});
