import type { ReactNode } from "react";
import { Text, type TextProps } from "react-native";
import { colors, typography } from "./tokens";

type Variant = keyof typeof typography;
type Tone = "default" | "muted" | "accent" | "danger" | "inverse" | "listening";

const TONES: Readonly<Record<Tone, string>> = {
  default: colors.text,
  muted: colors.textMuted,
  accent: colors.accent,
  danger: colors.danger,
  inverse: colors.textInverse,
  listening: colors.listening,
};

interface AppTextProps extends Omit<TextProps, "children"> {
  readonly variant?: Variant;
  readonly tone?: Tone;
  readonly children: ReactNode;
}

export function AppText({ variant = "body", tone = "default", style, children, ...rest }: AppTextProps) {
  return (
    <Text {...rest} style={[typography[variant], { color: TONES[tone] }, style]}>
      {children}
    </Text>
  );
}
