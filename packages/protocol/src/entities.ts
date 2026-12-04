import { z } from "zod";

/** Channel ids are URL-safe slugs, e.g. `general` or `site-b-crew`. */
export const channelIdSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/, {
  message: "channelId must be a lowercase slug of 1-40 characters",
});

/** A person as other channel members see them. */
export const userSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
});

export const channelSchema = z.object({
  id: channelIdSchema,
  name: z.string().min(1).max(60),
  description: z.string().max(200).nullable(),
  createdAt: z.iso.datetime(),
  createdBy: userSchema.nullable(),
});

/** Live state of a channel: who is connected and who holds the floor. */
export const channelSummarySchema = channelSchema.extend({
  onlineCount: z.number().int().nonnegative(),
  speaker: userSchema.nullable(),
});

export const floorStateSchema = z.object({
  channelId: channelIdSchema,
  speaker: userSchema.nullable(),
  transmissionId: z.string().nullable(),
  grantedAt: z.iso.datetime().nullable(),
});

export const transmissionStatusSchema = z.enum(["transcribing", "ready", "failed"]);

/** One push-to-talk transmission, live or uploaded, and its transcript. Audio is never kept by the server. */
export const transmissionSchema = z.object({
  id: z.string().min(1),
  channelId: channelIdSchema,
  speaker: userSchema,
  source: z.enum(["live", "upload"]),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  durationMs: z.number().int().nonnegative(),
  status: transmissionStatusSchema,
  transcript: z.string().nullable(),
  failureReason: z.string().nullable(),
});

export type User = z.infer<typeof userSchema>;
export type Channel = z.infer<typeof channelSchema>;
export type ChannelSummary = z.infer<typeof channelSummarySchema>;
export type FloorState = z.infer<typeof floorStateSchema>;
export type TransmissionStatus = z.infer<typeof transmissionStatusSchema>;
export type TransmissionDto = z.infer<typeof transmissionSchema>;
