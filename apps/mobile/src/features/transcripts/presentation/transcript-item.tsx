import { StyleSheet, View } from "react-native";
import { formatClockTime, formatDuration } from "@shared/lib/format";
import { AppText } from "@shared/ui/app-text";
import { Avatar } from "@shared/ui/avatar";
import { colors, radius, sizes, spacing } from "@shared/ui/tokens";
import type { Transmission } from "../domain/transmission";

interface TranscriptItemProps {
  readonly transmission: Transmission;
  readonly isOwn: boolean;
}

function body(transmission: Transmission): { text: string; tone: "default" | "muted" | "danger" } {
  switch (transmission.status) {
    case "transcribing":
      return { text: "Transcribing…", tone: "muted" };
    case "failed":
      return { text: "Couldn't transcribe this message.", tone: "danger" };
    case "ready":
      return transmission.transcript !== null && transmission.transcript.trim().length > 0
        ? { text: transmission.transcript, tone: "default" }
        : { text: "No speech detected.", tone: "muted" };
  }
}

export function TranscriptItem({ transmission, isOwn }: TranscriptItemProps) {
  const content = body(transmission);
  const speaker = isOwn ? "You" : transmission.speaker.name;
  const meta = `${formatClockTime(transmission.startedAt)} · ${formatDuration(transmission.durationMs)}`;
  return (
    <View
      style={[styles.row, isOwn && styles.own]}
      accessible
      accessibilityLabel={`${speaker} at ${formatClockTime(transmission.startedAt)}: ${content.text}`}
    >
      <Avatar name={transmission.speaker.name} />
      <View style={styles.body}>
        <View style={styles.header}>
          <AppText variant="label" numberOfLines={1} style={styles.name}>
            {speaker}
          </AppText>
          <AppText variant="caption" tone="muted">
            {meta}
          </AppText>
        </View>
        <AppText tone={content.tone} style={transmission.status === "transcribing" ? styles.pending : undefined}>
          {content.text}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: sizes.borderWidth,
    borderColor: colors.border,
  },
  own: { borderColor: colors.accentSoft },
  body: { flex: 1, gap: spacing.xxs },
  header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.sm },
  name: { flexShrink: 1 },
  pending: { fontStyle: "italic" },
});
