import { StyleSheet, View } from "react-native";
import { userMessage } from "@core/errors/app-error";
import { AppText } from "@shared/ui/app-text";
import { Button } from "@shared/ui/button";
import { colors, radius, sizes, spacing } from "@shared/ui/tokens";
import { describeCoverage } from "../domain/catch-up";
import { useCatchUp } from "./hooks/use-catch-up";

interface CatchUpCardProps {
  readonly channelId: string;
}

export function CatchUpCard({ channelId }: CatchUpCardProps) {
  const catchUp = useCatchUp(channelId);

  if (catchUp.isIdle) {
    return (
      <Button
        label="✨ Catch me up"
        variant="secondary"
        accessibilityHint="Summarises recent messages on this channel with AI"
        onPress={() => catchUp.mutate()}
      />
    );
  }

  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={styles.header}>
        <AppText variant="label" tone="accent">
          ✨ Catch me up
        </AppText>
        {!catchUp.isPending && <Button label="Close" variant="ghost" onPress={() => catchUp.reset()} />}
      </View>
      {catchUp.isPending && <AppText tone="muted">Reading the channel…</AppText>}
      {catchUp.isError && (
        <View style={styles.section}>
          <AppText tone="danger">{userMessage(catchUp.error)}</AppText>
          <Button label="Try again" variant="secondary" onPress={() => catchUp.mutate()} />
        </View>
      )}
      {catchUp.isSuccess && (
        <View style={styles.section}>
          <AppText>{catchUp.data.summary}</AppText>
          {catchUp.data.highlights.map((highlight, index) => (
            <AppText key={`${index}-${highlight}`} tone="muted">
              • {highlight}
            </AppText>
          ))}
          <AppText variant="caption" tone="muted">
            {describeCoverage(catchUp.data)} · AI-generated, may be inaccurate
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: sizes.borderWidth,
    borderColor: colors.accentSoft,
  },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  section: { gap: spacing.xs },
});
