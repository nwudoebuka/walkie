import { AppProviders } from "@providers/app-providers";
import { RootNavigator } from "@providers/root-navigator";

export default function RootLayout() {
  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  );
}
