import { z } from "zod";
import { channelIdSchema } from "./entities";

/** Join a channel. A connection is in at most one channel; joining another leaves the current one. */
export const joinMessage = z.object({ type: z.literal("join"), channelId: channelIdSchema });

export const leaveMessage = z.object({ type: z.literal("leave"), channelId: channelIdSchema });

/** Ask for the floor (push-to-talk pressed). Answered with `floor.granted` or `floor.denied`. */
export const floorRequestMessage = z.object({
  type: z.literal("floor.request"),
  channelId: channelIdSchema,
});

/** Give the floor back (push-to-talk released). */
export const floorReleaseMessage = z.object({
  type: z.literal("floor.release"),
  channelId: channelIdSchema,
});

export const clientMessage = z.discriminatedUnion("type", [
  joinMessage,
  leaveMessage,
  floorRequestMessage,
  floorReleaseMessage,
]);

export type ClientMessage = z.infer<typeof clientMessage>;
export type ClientMessageType = ClientMessage["type"];
