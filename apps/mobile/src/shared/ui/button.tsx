import { ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { AppText } from "./app-text";
import { colors, radius, sizes, spacing } from "./tokens";

type ButtonVariant = "primary" | "secondary" | "ghost";

interface ButtonProps {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: ButtonVariant;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly accessibilityHint?: string;
}

export function Button({ label, onPress, variant = "primary", loading = false, disabled = false, accessibilityHint }: ButtonProps) {
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      {...(accessibilityHint === undefined ? {} : { accessibilityHint })}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.base, styles[variant], pressed && styles.pressed, inactive && styles.inactive]}
    >
      {loading ? (
        <ActivityIndicator color={variant === "primary" ? colors.textInverse : colors.text} />
      ) : (
        <AppText variant="label" tone={variant === "primary" ? "inverse" : "default"}>
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: sizes.touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.surfaceRaised, borderWidth: sizes.borderWidth, borderColor: colors.border },
  ghost: { backgroundColor: "transparent" },
  pressed: { opacity: 0.8 },
  inactive: { opacity: 0.5 },
});
