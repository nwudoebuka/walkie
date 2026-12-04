import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@shared/ui/app-text";
import { colors, radius, sizes, spacing } from "@shared/ui/tokens";
import type { Channel } from "../domain/channel";

interface ChannelRowProps {
  readonly channel: Channel;
  readonly onPress: (channelId: string) => void;
}

function describeActivity(channel: Channel): string {
  if (channel.speaker !== null) {
    return `${channel.speaker.name} is talking`;
  }
  return channel.onlineCount === 1 ? "1 person online" : `${channel.onlineCount} people online`;
}

export function ChannelRow({ channel, onPress }: ChannelRowProps) {
  const activity = describeActivity(channel);
  const live = channel.speaker !== null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${channel.name}, ${activity}`}
      accessibilityHint="Opens the channel"
      onPress={() => onPress(channel.id)}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.indicator, live ? styles.live : channel.onlineCount > 0 ? styles.online : styles.quiet]} />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          # {channel.name}
        </AppText>
        {channel.description !== null && (
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {channel.description}
          </AppText>
        )}
        <AppText variant="caption" tone={live ? "accent" : "muted"}>
          {activity}
        </AppText>
      </View>
    </Pressable>
  );
}

const INDICATOR_SIZE = 10;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: sizes.touchTarget,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: sizes.borderWidth,
    borderColor: colors.border,
  },
  pressed: { backgroundColor: colors.surfaceRaised },
  indicator: { width: INDICATOR_SIZE, height: INDICATOR_SIZE, borderRadius: radius.pill },
  live: { backgroundColor: colors.accent },
  online: { backgroundColor: colors.success },
  quiet: { backgroundColor: colors.disabled },
  body: { flex: 1, gap: spacing.xxs },
});
