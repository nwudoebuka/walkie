export const colors = {
  background: "#0E1116",
  surface: "#171B22",
  surfaceRaised: "#1F2530",
  border: "#2A313C",
  text: "#F2F4F7",
  textMuted: "#9AA4B2",
  textInverse: "#0E1116",
  accent: "#FF6B2C",
  accentPressed: "#E2551A",
  accentSoft: "rgba(255, 107, 44, 0.16)",
  listening: "#3BA4FF",
  listeningSoft: "rgba(59, 164, 255, 0.16)",
  success: "#34C759",
  warning: "#FFB020",
  warningSoft: "rgba(255, 176, 32, 0.14)",
  danger: "#FF453A",
  dangerSoft: "rgba(255, 69, 58, 0.14)",
  disabled: "#3A424F",
  overlay: "rgba(0, 0, 0, 0.5)",
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 20,
  pill: 999,
} as const;

export const typography = {
  caption: { fontSize: 12, lineHeight: 16 },
  body: { fontSize: 16, lineHeight: 22 },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  label: { fontSize: 14, lineHeight: 18, fontWeight: "600" },
  title: { fontSize: 22, lineHeight: 28, fontWeight: "700" },
  display: { fontSize: 32, lineHeight: 38, fontWeight: "800" },
} as const;

export const sizes = {
  touchTarget: 44,
  avatar: 32,
  pttButton: 168,
  levelMeterHeight: 6,
  borderWidth: 1,
  pttRingWidth: 6,
} as const;
