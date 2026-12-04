import { z } from "zod";
import { channelIdSchema, transmissionSchema, userSchema } from "./entities";

export const sessionReadyMessage = z.object({
  type: z.literal("session.ready"),
  sessionId: z.string().min(1),
  user: userSchema,
});

/** Snapshot sent to the joining connection only. */
export const channelJoinedMessage = z.object({
  type: z.literal("channel.joined"),
  channelId: channelIdSchema,
  users: z.array(userSchema),
  speaker: userSchema.nullable(),
});

export const channelLeftMessage = z.object({
  type: z.literal("channel.left"),
  channelId: channelIdSchema,
});

/** Broadcast to the channel: its creator deleted it. Leave and stop showing it. */
export const channelDeletedMessage = z.object({
  type: z.literal("channel.deleted"),
  channelId: channelIdSchema,
});

export const presenceUpdateMessage = z.object({
  type: z.literal("presence.update"),
  channelId: channelIdSchema,
  users: z.array(userSchema),
});

/** Sent to the requester only: start streaming audio frames now. */
export const floorGrantedMessage = z.object({
  type: z.literal("floor.granted"),
  channelId: channelIdSchema,
  transmissionId: z.string().min(1),
  maxDurationMs: z.number().int().positive(),
});

export const floorDeniedMessage = z.object({
  type: z.literal("floor.denied"),
  channelId: channelIdSchema,
  reason: z.enum(["busy", "not_in_channel"]),
  speaker: userSchema.nullable(),
});

/** Broadcast to the channel: someone is talking. */
export const floorTakenMessage = z.object({
  type: z.literal("floor.taken"),
  channelId: channelIdSchema,
  speaker: userSchema,
  transmissionId: z.string().min(1),
});

export const floorReleaseReasonSchema = z.enum([
  "released",
  "expired",
  "max_duration",
  "disconnected",
  "left",
  "shutdown",
]);

/** Broadcast to the channel: the floor is free again. */
export const floorReleasedMessage = z.object({
  type: z.literal("floor.released"),
  channelId: channelIdSchema,
  speaker: userSchema,
  transmissionId: z.string().min(1),
  reason: floorReleaseReasonSchema,
});

/** A transmission was stored and is being transcribed. */
export const transmissionCreatedMessage = z.object({
  type: z.literal("transmission.created"),
  channelId: channelIdSchema,
  transmission: transmissionSchema,
});

export const transcriptReadyMessage = z.object({
  type: z.literal("transcript.ready"),
  channelId: channelIdSchema,
  transmission: transmissionSchema,
});

export const transcriptFailedMessage = z.object({
  type: z.literal("transcript.failed"),
  channelId: channelIdSchema,
  transmission: transmissionSchema,
});

export const errorCodeSchema = z.enum([
  "invalid_message",
  "rate_limited",
  "not_found",
  "forbidden",
  "conflict",
  "floor_not_held",
  "internal",
]);

export const errorMessage = z.object({
  type: z.literal("error"),
  code: errorCodeSchema,
  message: z.string(),
});

export const serverMessage = z.discriminatedUnion("type", [
  sessionReadyMessage,
  channelJoinedMessage,
  channelLeftMessage,
  channelDeletedMessage,
  presenceUpdateMessage,
  floorGrantedMessage,
  floorDeniedMessage,
  floorTakenMessage,
  floorReleasedMessage,
  transmissionCreatedMessage,
  transcriptReadyMessage,
  transcriptFailedMessage,
  errorMessage,
]);

export type ServerMessage = z.infer<typeof serverMessage>;
export type ServerMessageType = ServerMessage["type"];
export type FloorReleaseReason = z.infer<typeof floorReleaseReasonSchema>;
export type ErrorCode = z.infer<typeof errorCodeSchema>;
