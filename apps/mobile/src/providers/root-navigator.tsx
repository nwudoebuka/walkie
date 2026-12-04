import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useSessionState } from "@features/auth";
import { StateView } from "@shared/ui/state-view";
import { colors } from "@shared/ui/tokens";

const SCREEN_OPTIONS = {
  headerStyle: { backgroundColor: colors.background },
  headerTintColor: colors.text,
  headerShadowVisible: false,
  contentStyle: { backgroundColor: colors.background },
} as const;

/** Routes guarded by the session: signed-out users only reach sign-in, signed-in users never see it. */
export function RootNavigator() {
  const session = useSessionState();
  if (session.status === "restoring") {
    return <StateView loading title="Walkie" />;
  }
  const signedIn = session.status === "signedIn";
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={SCREEN_OPTIONS}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" options={{ title: "Channels" }} />
          <Stack.Screen name="channel/[channelId]" options={{ title: "" }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
