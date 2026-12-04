import type { ExpoConfig } from "expo/config";

const MICROPHONE_REASON = "Walkie uses the microphone only while you hold the talk button.";

const config: ExpoConfig = {
  name: "Walkie",
  slug: "walkie",
  scheme: "walkie",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "dark",
  backgroundColor: "#0E1116",
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.walkie.app",
    infoPlist: {
      NSMicrophoneUsageDescription: MICROPHONE_REASON,
    },
  },
  android: {
    package: "com.walkie.app",
    permissions: ["android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS"],
    adaptiveIcon: {
      backgroundColor: "#0E1116",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "expo-router",
    "expo-secure-store",
    [
      "react-native-audio-api",
      {
        iosMicrophonePermission: MICROPHONE_REASON,
        iosBackgroundMode: false,
        androidForegroundService: false,
        androidPermissions: ["android.permission.RECORD_AUDIO", "android.permission.MODIFY_AUDIO_SETTINGS"],
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
};

export default config;
