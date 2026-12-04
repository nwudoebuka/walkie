export interface Speaker {
  readonly id: string;
  readonly name: string;
}

export type DeniedReason = "busy" | "not_in_channel" | "microphone" | "offline";

/**
 * Push-to-talk state, from this device's point of view. The server is the authority on the floor; this
 * machine only reflects what it said, plus the moments in between (requesting, releasing).
 */
export type PttState =
  | { readonly kind: "idle" }
  | { readonly kind: "requesting"; readonly releaseQueued: boolean }
  | { readonly kind: "talking"; readonly transmissionId: string; readonly maxDurationMs: number }
  | { readonly kind: "releasing" }
  | { readonly kind: "listening"; readonly speaker: Speaker }
  | { readonly kind: "denied"; readonly reason: DeniedReason; readonly speaker: Speaker | null };

export type PttEvent =
  | { readonly type: "press" }
  | { readonly type: "release" }
  | { readonly type: "blocked"; readonly reason: "microphone" | "offline" }
  | { readonly type: "granted"; readonly transmissionId: string; readonly maxDurationMs: number }
  | { readonly type: "denied"; readonly reason: "busy" | "not_in_channel"; readonly speaker: Speaker | null }
  | { readonly type: "floorTaken"; readonly speaker: Speaker }
  | { readonly type: "floorReleased"; readonly speakerId: string }
  | { readonly type: "snapshot"; readonly speaker: Speaker | null }
  | { readonly type: "deniedTimeout" }
  | { readonly type: "releaseTimeout" }
  | { readonly type: "captureFailed" }
  | { readonly type: "connectionLost" };

/** Side effects the presentation layer must run after a transition. */
export type PttEffect = "requestFloor" | "releaseFloor" | "startStreaming" | "stopStreaming";

export interface PttTransition {
  readonly state: PttState;
  readonly effects: readonly PttEffect[];
}

export const IDLE: PttState = { kind: "idle" };

const stay = (state: PttState): PttTransition => ({ state, effects: [] });
const go = (state: PttState, ...effects: PttEffect[]): PttTransition => ({ state, effects });

function afterFloorFreed(state: PttState): PttState {
  return state.kind === "denied" ? { ...state, speaker: null } : IDLE;
}

function othersFloor(state: PttState, event: PttEvent, selfId: string): PttTransition | null {
  if (event.type === "floorTaken" && event.speaker.id !== selfId) {
    if (state.kind === "idle" || state.kind === "listening") {
      return stay({ kind: "listening", speaker: event.speaker });
    }
    if (state.kind === "denied") {
      return stay({ ...state, speaker: event.speaker });
    }
    return null;
  }
  if (event.type === "floorReleased" && event.speakerId !== selfId) {
    if (state.kind === "listening" && state.speaker.id === event.speakerId) {
      return stay(IDLE);
    }
    if (state.kind === "denied" && state.speaker?.id === event.speakerId) {
      return stay(afterFloorFreed(state));
    }
    return null;
  }
  if (event.type === "snapshot" && (state.kind === "idle" || state.kind === "listening")) {
    return stay(event.speaker === null || event.speaker.id === selfId ? IDLE : { kind: "listening", speaker: event.speaker });
  }
  return null;
}

/**
 * Pure transition function. `selfId` is this user's id, used to tell our own floor events from others'.
 * Unexpected events leave the state unchanged.
 */
export function transition(state: PttState, event: PttEvent, selfId: string): PttTransition {
  if (event.type === "connectionLost") {
    return state.kind === "talking" ? go(IDLE, "stopStreaming") : stay(IDLE);
  }
  const fromOthers = othersFloor(state, event, selfId);
  if (fromOthers !== null) {
    return fromOthers;
  }

  switch (state.kind) {
    case "idle":
      if (event.type === "press") {
        return go({ kind: "requesting", releaseQueued: false }, "requestFloor");
      }
      if (event.type === "blocked") {
        return stay({ kind: "denied", reason: event.reason, speaker: null });
      }
      return stay(state);

    case "listening":
      if (event.type === "press") {
        return stay({ kind: "denied", reason: "busy", speaker: state.speaker });
      }
      return stay(state);

    case "requesting":
      switch (event.type) {
        case "release":
          return stay({ kind: "requesting", releaseQueued: true });
        case "granted":
          return state.releaseQueued
            ? go({ kind: "releasing" }, "releaseFloor")
            : go({ kind: "talking", transmissionId: event.transmissionId, maxDurationMs: event.maxDurationMs }, "startStreaming");
        case "denied":
          return stay({ kind: "denied", reason: event.reason, speaker: event.speaker });
        default:
          return stay(state);
      }

    case "talking":
      switch (event.type) {
        case "release":
          return go({ kind: "releasing" }, "stopStreaming", "releaseFloor");
        case "captureFailed":
          return go({ kind: "denied", reason: "microphone", speaker: null }, "stopStreaming", "releaseFloor");
        case "floorReleased":
          return event.speakerId === selfId ? go(IDLE, "stopStreaming") : stay(state);
        default:
          return stay(state);
      }

    case "releasing":
      if ((event.type === "floorReleased" && event.speakerId === selfId) || event.type === "releaseTimeout") {
        return stay(IDLE);
      }
      return stay(state);

    case "denied":
      if (event.type === "deniedTimeout") {
        return stay(state.speaker === null ? IDLE : { kind: "listening", speaker: state.speaker });
      }
      if (event.type === "press" && state.speaker === null) {
        return go({ kind: "requesting", releaseQueued: false }, "requestFloor");
      }
      return stay(state);
  }
}

/** Who is talking right now as far as this device knows, including ourselves. */
export function currentSpeakerId(state: PttState, selfId: string): string | null {
  switch (state.kind) {
    case "talking":
      return selfId;
    case "listening":
      return state.speaker.id;
    case "denied":
      return state.speaker?.id ?? null;
    default:
      return null;
  }
}
