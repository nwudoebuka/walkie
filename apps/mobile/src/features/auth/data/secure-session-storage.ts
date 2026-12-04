import * as SecureStore from "expo-secure-store";

/** Where the session token lives between launches. Tokens go to the keychain/keystore, never AsyncStorage. */
export interface SessionStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  clear(): Promise<void>;
}

const KEY = "walkie.session";

export const secureSessionStorage: SessionStorage = {
  read: () => SecureStore.getItemAsync(KEY),
  write: (value) => SecureStore.setItemAsync(KEY, value),
  clear: () => SecureStore.deleteItemAsync(KEY),
};
