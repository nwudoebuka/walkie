import { z } from "zod";
import { channelIdSchema, channelSchema, channelSummarySchema, transmissionSchema, userSchema } from "./entities";

export const createSessionRequestSchema = z.object({
  name: z.string().trim().min(1).max(40),
});

export const createSessionResponseSchema = z.object({
  token: z.string().min(1),
  expiresAt: z.iso.datetime(),
  user: userSchema,
});

export const createChannelRequestSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(200).optional(),
});

export const channelParamsSchema = z.object({ channelId: channelIdSchema });

export const transmissionParamsSchema = z.object({
  channelId: channelIdSchema,
  transmissionId: z.uuid(),
});

export const listChannelsResponseSchema = z.object({ channels: z.array(channelSummarySchema) });
export const channelResponseSchema = z.object({ channel: channelSchema });

export const listTransmissionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  before: z.iso.datetime().optional(),
});

export const listTransmissionsResponseSchema = z.object({
  transmissions: z.array(transmissionSchema),
  nextBefore: z.iso.datetime().nullable(),
});

export const catchUpRequestSchema = z.object({
  since: z.iso.datetime().optional(),
});

export const catchUpResponseSchema = z.object({
  channelId: channelIdSchema,
  summary: z.string(),
  highlights: z.array(z.string()),
  transmissionCount: z.number().int().nonnegative(),
  from: z.iso.datetime().nullable(),
  to: z.iso.datetime().nullable(),
});

/** Every HTTP error response has this shape. */
export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    details: z.unknown().optional(),
  }),
});

export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;
export type CreateSessionResponse = z.infer<typeof createSessionResponseSchema>;
export type CreateChannelRequest = z.infer<typeof createChannelRequestSchema>;
export type ListChannelsResponse = z.infer<typeof listChannelsResponseSchema>;
export type ListTransmissionsQuery = z.infer<typeof listTransmissionsQuerySchema>;
export type ListTransmissionsResponse = z.infer<typeof listTransmissionsResponseSchema>;
export type CatchUpRequest = z.infer<typeof catchUpRequestSchema>;
export type CatchUpResponse = z.infer<typeof catchUpResponseSchema>;
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
