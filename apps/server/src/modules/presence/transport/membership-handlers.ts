import type { FastifyInstance, FastifyRequest } from "fastify";
import { channelParamsSchema, type User } from "@walkie/protocol";
import type { Gateway, Session } from "@core/gateway";
import { parseInput } from "@core/http";
import type { PresenceService } from "../application/presence-service";

export type LeaveReason = "left" | "disconnected";

export interface MembershipDeps {
  readonly gateway: Gateway;
  readonly presence: PresenceService;
  readonly assertChannelExists: (channelId: string) => Promise<void>;
  readonly channelExists: (channelId: string) => Promise<boolean>;
  readonly currentSpeaker: (channelId: string) => Promise<User | null>;
  /** Runs before a session leaves a channel, e.g. to end its transmission. */
  readonly beforeLeave: (session: Session, reason: LeaveReason) => Promise<void>;
}

async function leave(deps: MembershipDeps, session: Session, reason: LeaveReason): Promise<void> {
  const channelId = session.channelId;
  if (channelId === null) {
    return;
  }
  await deps.beforeLeave(session, reason);
  await deps.gateway.leaveChannel(session);
  await deps.presence.leave(channelId, session.id);
}

/** Backstop for clients that ignored `channel.deleted`: the server, not the client, decides membership. */
async function evictFromDeletedChannel(deps: MembershipDeps, channelId: string): Promise<void> {
  for (const session of deps.gateway.localSessions(channelId)) {
    await leave(deps, session, "left");
    session.send({ type: "channel.deleted", channelId });
  }
}

export function registerMembershipHandlers(deps: MembershipDeps): void {
  const { gateway, presence } = deps;

  gateway.on("join", async (session, message) => {
    await deps.assertChannelExists(message.channelId);
    if (session.channelId !== message.channelId) {
      await leave(deps, session, "left");
      await gateway.joinChannel(session, message.channelId);
      await presence.join(message.channelId, session);
    }
    session.send({
      type: "channel.joined",
      channelId: message.channelId,
      users: await presence.users(message.channelId),
      speaker: await deps.currentSpeaker(message.channelId),
    });
  });

  gateway.on("leave", async (session, message) => {
    if (session.channelId === message.channelId) {
      await leave(deps, session, "left");
    }
    session.send({ type: "channel.left", channelId: message.channelId });
  });

  gateway.onDisconnect(async (session) => {
    await leave(deps, session, "disconnected");
  });

  gateway.onHeartbeat(async (channelIds) => {
    for (const channelId of channelIds) {
      if (await deps.channelExists(channelId)) {
        await presence.heartbeat(channelId, gateway.hub.localSessionIds(channelId));
      } else {
        await evictFromDeletedChannel(deps, channelId);
      }
    }
  });
}

export function registerPresenceRoutes(
  app: FastifyInstance,
  presence: PresenceService,
  authenticate: (request: FastifyRequest) => Promise<User>,
  assertChannelExists: (channelId: string) => Promise<void>,
): void {
  app.get("/v1/channels/:channelId/presence", async (request) => {
    await authenticate(request);
    const { channelId } = parseInput(channelParamsSchema, request.params, "params");
    await assertChannelExists(channelId);
    return { channelId, users: await presence.users(channelId) };
  });
}
