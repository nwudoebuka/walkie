import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";
import type { MicrophonePermissionState } from "@core/audio/audio-ports";
import { microphonePermissionToken } from "@core/di/core-tokens";
import { useDependency } from "@core/di/container";
import { logger } from "@core/logging/logger";
import type { PttState } from "../../domain/ptt-machine";
import { floorGatewayToken } from "../dependencies";
import { describePttState } from "../ptt-labels";
import { PttController } from "../ptt-controller";

const DENIED_DISPLAY_MS = 2_500;
const RELEASE_TIMEOUT_MS = 3_000;

export interface PushToTalk {
  readonly state: PttState;
  readonly microphone: MicrophonePermissionState | "unknown";
  press(): void;
  release(): void;
}

function playHaptic(state: PttState): void {
  const feedback =
    state.kind === "talking"
      ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
      : state.kind === "releasing"
        ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        : state.kind === "denied"
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
          : null;
  feedback?.catch(() => undefined);
}

/** Push-to-talk for one channel: React only sees state transitions, never audio. */
export function usePushToTalk(channelId: string, selfId: string): PushToTalk {
  const gateway = useDependency(floorGatewayToken);
  const permission = useDependency(microphonePermissionToken);
  const controller = useMemo(
    () => new PttController(gateway, channelId, selfId, logger),
    [gateway, channelId, selfId],
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const [microphone, setMicrophone] = useState<MicrophonePermissionState | "unknown">("unknown");
  const holdingRef = useRef(false);
  const previousKind = useRef(state.kind);

  useEffect(() => controller.attach(), [controller]);

  useEffect(() => {
    void permission.check().then(setMicrophone);
  }, [permission]);

  useEffect(() => {
    if (previousKind.current !== state.kind) {
      previousKind.current = state.kind;
      AccessibilityInfo.announceForAccessibility(describePttState(state).title);
      playHaptic(state);
    }
    const timeout =
      state.kind === "denied"
        ? { ms: DENIED_DISPLAY_MS, event: { type: "deniedTimeout" } as const }
        : state.kind === "releasing"
          ? { ms: RELEASE_TIMEOUT_MS, event: { type: "releaseTimeout" } as const }
          : null;
    if (timeout === null) {
      return undefined;
    }
    const timer = setTimeout(() => controller.dispatch(timeout.event), timeout.ms);
    return () => clearTimeout(timer);
  }, [state, controller]);

  const press = useCallback(() => {
    holdingRef.current = true;
    if (microphone === "granted") {
      controller.dispatch({ type: "press" });
      return;
    }
    void permission.request().then((result) => {
      setMicrophone(result);
      if (result !== "granted") {
        controller.dispatch({ type: "blocked", reason: "microphone" });
      } else if (holdingRef.current) {
        controller.dispatch({ type: "press" });
      }
    });
  }, [microphone, permission, controller]);

  const release = useCallback(() => {
    holdingRef.current = false;
    controller.dispatch({ type: "release" });
  }, [controller]);

  return { state, microphone, press, release };
}
