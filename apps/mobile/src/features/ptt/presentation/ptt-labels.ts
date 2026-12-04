import type { PttState } from "../domain/ptt-machine";

export interface PttLabel {
  readonly title: string;
  readonly hint: string;
}

const DENIED_HINTS = {
  busy: "Wait until they finish, then try again.",
  not_in_channel: "Still joining the channel. Try again in a second.",
  microphone: "Walkie needs the microphone to send your voice.",
  offline: "You're offline. Reconnecting…",
} as const;

export function describePttState(state: PttState): PttLabel {
  switch (state.kind) {
    case "idle":
      return { title: "Hold to talk", hint: "Press and hold the button, release when you're done." };
    case "requesting":
      return { title: "Getting the channel…", hint: "Keep holding." };
    case "talking":
      return { title: "You're live", hint: "Release to finish." };
    case "releasing":
      return { title: "Sending…", hint: "Your message is being transcribed." };
    case "listening":
      return { title: `${state.speaker.name} is talking`, hint: "You can talk when they release." };
    case "denied":
      return {
        title: state.reason === "busy" && state.speaker !== null ? `${state.speaker.name} has the channel` : "Can't talk right now",
        hint: DENIED_HINTS[state.reason],
      };
  }
}
