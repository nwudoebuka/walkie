import { ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "@shared/ui/app-text";
import { Avatar } from "@shared/ui/avatar";
import { spacing } from "@shared/ui/tokens";
import { orderMembers, type Member } from "../domain/presence";

interface PresenceBarProps {
  readonly members: readonly Member[];
  readonly selfId: string | null;
  readonly speakerId: string | null;
}

export function PresenceBar({ members, selfId, speakerId }: PresenceBarProps) {
  const ordered = orderMembers(members, selfId);
  const label = members.length === 1 ? "Only you here" : `${members.length} online`;
  return (
    <View style={styles.container} accessibilityLabel={`${label}: ${ordered.map((member) => member.name).join(", ")}`}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.avatars}>
        {ordered.map((member) => (
          <Avatar
            key={member.id}
            name={member.name}
            label={member.id === selfId ? `${member.name} (you)` : member.name}
            highlighted={member.id === speakerId}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  avatars: { gap: spacing.xs },
});
