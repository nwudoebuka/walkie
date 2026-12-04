import { StyleSheet, View } from "react-native";
import { initials } from "@shared/lib/format";
import { AppText } from "./app-text";
import { colors, radius, sizes } from "./tokens";

interface AvatarProps {
  readonly name: string;
  readonly label?: string;
  readonly highlighted?: boolean;
}

export function Avatar({ name, label, highlighted = false }: AvatarProps) {
  return (
    <View accessibilityLabel={label ?? name} style={[styles.circle, highlighted && styles.highlighted]}>
      <AppText variant="caption" tone={highlighted ? "inverse" : "default"}>
        {initials(name)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    width: sizes.avatar,
    height: sizes.avatar,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceRaised,
    borderWidth: sizes.borderWidth,
    borderColor: colors.border,
  },
  highlighted: { backgroundColor: colors.accent, borderColor: colors.accent },
});
