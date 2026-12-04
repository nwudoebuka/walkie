import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { userMessage } from "@core/errors/app-error";
import { Button } from "@shared/ui/button";
import { TextField } from "@shared/ui/text-field";
import { colors, radius, sizes, spacing } from "@shared/ui/tokens";
import { CHANNEL_NAME_MAX_LENGTH, checkChannelName, type Channel } from "../domain/channel";
import { useCreateChannel } from "./hooks/use-channels";

interface CreateChannelFormProps {
  readonly onCreated: (channel: Channel) => void;
  readonly onCancel: () => void;
}

export function CreateChannelForm({ onCreated, onCancel }: CreateChannelFormProps) {
  const [name, setName] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const createChannel = useCreateChannel();

  const submit = () => {
    const check = checkChannelName(name);
    if (!check.ok) {
      setValidationError(check.reason);
      return;
    }
    setValidationError(null);
    createChannel.mutate({ name: check.name }, { onSuccess: onCreated });
  };

  return (
    <View style={styles.card}>
      <TextField
        label="Channel name"
        placeholder="e.g. Site B crew"
        value={name}
        onChangeText={setName}
        maxLength={CHANNEL_NAME_MAX_LENGTH}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={submit}
        error={validationError ?? (createChannel.isError ? userMessage(createChannel.error) : null)}
      />
      <View style={styles.actions}>
        <Button label="Cancel" variant="ghost" onPress={onCancel} />
        <Button label="Create" onPress={submit} loading={createChannel.isPending} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: sizes.borderWidth,
    borderColor: colors.border,
  },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm },
});
