import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { userMessage } from "@core/errors/app-error";
import { AppText } from "@shared/ui/app-text";
import { Button } from "@shared/ui/button";
import { Screen } from "@shared/ui/screen";
import { TextField } from "@shared/ui/text-field";
import { spacing } from "@shared/ui/tokens";
import { checkDisplayName, DISPLAY_NAME_MAX_LENGTH } from "../domain/session";
import { useSignIn } from "./hooks/use-sign-in";

export function SignInScreen() {
  const [name, setName] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const signIn = useSignIn();

  const submit = () => {
    const check = checkDisplayName(name);
    if (!check.ok) {
      setValidationError(check.reason);
      return;
    }
    setValidationError(null);
    signIn.mutate(check.name);
  };

  const error = validationError ?? (signIn.isError ? userMessage(signIn.error) : null);

  return (
    <Screen edges={["top", "bottom", "left", "right"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.container}>
        <View style={styles.hero}>
          <AppText variant="display" accessibilityRole="header">
            Walkie
          </AppText>
          <AppText tone="muted">
            Hold to talk. Everyone on the channel hears you live, and every message is transcribed.
          </AppText>
        </View>
        <View style={styles.form}>
          <TextField
            label="Your name"
            placeholder="e.g. Sam from Gate 4"
            value={name}
            onChangeText={setName}
            maxLength={DISPLAY_NAME_MAX_LENGTH}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={submit}
            error={error}
          />
          <Button label="Start talking" onPress={submit} loading={signIn.isPending} />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "center", gap: spacing.xl },
  hero: { gap: spacing.sm },
  form: { gap: spacing.md },
});
