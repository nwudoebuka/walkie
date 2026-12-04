import { StyleSheet, View } from "react-native";
import { AppText } from "./app-text";
import { Button } from "./button";
import { colors, radius, spacing } from "./tokens";

type BannerTone = "info" | "warning" | "error";

const BACKGROUNDS: Readonly<Record<BannerTone, string>> = {
  info: colors.listeningSoft,
  warning: colors.warningSoft,
  error: colors.dangerSoft,
};

interface BannerProps {
  readonly tone: BannerTone;
  readonly message: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}

export function Banner({ tone, message, actionLabel, onAction }: BannerProps) {
  return (
    <View accessibilityRole="alert" style={[styles.container, { backgroundColor: BACKGROUNDS[tone] }]}>
      <AppText style={styles.message}>{message}</AppText>
      {actionLabel !== undefined && onAction !== undefined && (
        <Button label={actionLabel} variant="secondary" onPress={onAction} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    paddingLeft: spacing.md,
    borderRadius: radius.md,
  },
  message: { flex: 1 },
});
