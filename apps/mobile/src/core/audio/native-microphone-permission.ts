import { AudioManager } from "react-native-audio-api";
import type { MicrophonePermission, MicrophonePermissionState } from "./audio-ports";

const STATES = {
  Granted: "granted",
  Denied: "denied",
  Undetermined: "undetermined",
} as const satisfies Record<string, MicrophonePermissionState>;

export class NativeMicrophonePermission implements MicrophonePermission {
  async check(): Promise<MicrophonePermissionState> {
    return STATES[await AudioManager.checkRecordingPermissions()];
  }

  async request(): Promise<MicrophonePermissionState> {
    return STATES[await AudioManager.requestRecordingPermissions()];
  }
}
