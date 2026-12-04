import { focusManager } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";
import { configureAudioSession } from "@core/audio/audio-session";
import { realtimeClientToken } from "@core/di/core-tokens";
import { useDependency } from "@core/di/container";
import { logger } from "@core/logging/logger";
import { currentToken, sessionStore } from "@features/auth";
import { endSession } from "../create-container";

/** App-wide wiring: audio session, refetch on foreground, and one socket that follows the session. */
export function useAppLifecycle(): void {
  const realtime = useDependency(realtimeClientToken);

  useEffect(() => {
    try {
      configureAudioSession();
    } catch (error) {
      logger.warn("could not configure the audio session", { error });
    }
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
        focusManager.setFocused(status === "active");
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const follow = () => {
      const token = currentToken();
      if (token === null) {
        realtime.disconnect();
      } else {
        realtime.connect(token);
      }
    };
    follow();
    const stopSession = sessionStore.subscribe(follow);
    const stopStatus = realtime.onStatus((status) => {
      if (status === "unauthorized") {
        endSession();
      }
    });
    return () => {
      stopSession();
      stopStatus();
      realtime.disconnect();
    };
  }, [realtime]);
}
