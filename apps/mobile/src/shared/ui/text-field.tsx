import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { AppText } from "./app-text";
import { colors, radius, sizes, spacing, typography } from "./tokens";

interface TextFieldProps extends Omit<TextInputProps, "style" | "placeholderTextColor"> {
  readonly label: string;
  readonly error?: string | null;
}

export function TextField({ label, error = null, ...inputProps }: TextFieldProps) {
  return (
    <View style={styles.container}>
      <AppText variant="label" tone="muted">
        {label}
      </AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, error !== null && styles.inputError]}
        {...inputProps}
      />
      {error !== null && (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  input: {
    ...typography.body,
    minHeight: sizes.touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: sizes.borderWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  inputError: { borderColor: colors.danger },
});
