import { AudioManager } from "react-native-audio-api";

/**
 * Play-and-record so we can listen and talk without reconfiguring, with the loudspeaker as the default
 * route (otherwise iOS plays through the earpiece) and Bluetooth headsets allowed.
 */
export function configureAudioSession(): void {
  AudioManager.setSystemOptions({
    ios: {
      category: "playAndRecord",
      mode: "voiceChat",
      options: ["defaultToSpeaker", "allowBluetoothHFP", "allowBluetoothA2DP"],
    },
  });
}
