import { ActivityIndicator, StyleSheet, View } from "react-native";
import { AppText } from "./app-text";
import { Button } from "./button";
import { colors, spacing } from "./tokens";

interface StateViewProps {
  readonly title: string;
  readonly message?: string;
  readonly loading?: boolean;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

/** Centered loading, empty or error state. */
export function StateView({ title, message, loading = false, actionLabel, onAction }: StateViewProps) {
  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      {loading && <ActivityIndicator color={colors.accent} />}
      <AppText variant="bodyStrong" style={styles.centered}>
        {title}
      </AppText>
      {message !== undefined && (
        <AppText tone="muted" style={styles.centered}>
          {message}
        </AppText>
      )}
      {actionLabel !== undefined && onAction !== undefined && (
        <Button label={actionLabel} variant="secondary" onPress={onAction} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.sm, padding: spacing.lg },
  centered: { textAlign: "center" },
});
