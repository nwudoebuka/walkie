import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@shared/ui/app-text";
import { colors, radius, sizes } from "@shared/ui/tokens";
import type { PttState } from "../domain/ptt-machine";

interface PttButtonProps {
  readonly state: PttState;
  readonly label: string;
  readonly hint: string;
  readonly disabled: boolean;
  readonly onPressIn: () => void;
  readonly onPressOut: () => void;
}

const FILL: Readonly<Record<PttState["kind"], string>> = {
  idle: colors.surfaceRaised,
  requesting: colors.accentSoft,
  talking: colors.accent,
  releasing: colors.accentSoft,
  listening: colors.listeningSoft,
  denied: colors.dangerSoft,
};

const RING: Readonly<Record<PttState["kind"], string>> = {
  idle: colors.accent,
  requesting: colors.accent,
  talking: colors.accentPressed,
  releasing: colors.accent,
  listening: colors.listening,
  denied: colors.danger,
};

const CAPTIONS: Readonly<Record<PttState["kind"], string>> = {
  idle: "HOLD",
  requesting: "…",
  talking: "LIVE",
  releasing: "SENT",
  listening: "LISTEN",
  denied: "WAIT",
};

export function PttButton({ state, label, hint, disabled, onPressIn, onPressOut }: PttButtonProps) {
  const pressed = state.kind === "talking" || state.kind === "requesting";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled, selected: state.kind === "talking", busy: state.kind === "requesting" }}
      accessibilityLiveRegion="assertive"
      disabled={disabled}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      hitSlop={sizes.touchTarget / 2}
      style={styles.pressable}
    >
      <View
        style={[
          styles.circle,
          { backgroundColor: FILL[state.kind], borderColor: RING[state.kind] },
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        <AppText variant="title" tone={state.kind === "talking" ? "inverse" : "default"}>
          {CAPTIONS[state.kind]}
        </AppText>
      </View>
    </Pressable>
  );
}

const PRESSED_SCALE = 0.94;

const styles = StyleSheet.create({
  pressable: { alignSelf: "center" },
  circle: {
    width: sizes.pttButton,
    height: sizes.pttButton,
    borderRadius: radius.pill,
    borderWidth: sizes.pttRingWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { transform: [{ scale: PRESSED_SCALE }] },
  disabled: { opacity: 0.4 },
});
