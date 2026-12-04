export interface ChannelMember {
  readonly id: string;
  readonly name: string;
}

export interface Channel {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly onlineCount: number;
  readonly speaker: ChannelMember | null;
  /** Null for built-in channels. */
  readonly createdById: string | null;
}

export interface NewChannel {
  readonly name: string;
  readonly description?: string;
}

/** Lists, creates and deletes channels. Live state (who's online, who's talking) is a snapshot from the last fetch. */
export interface ChannelRepository {
  list(): Promise<readonly Channel[]>;
  get(channelId: string): Promise<Channel>;
  create(channel: NewChannel): Promise<Channel>;
  delete(channelId: string): Promise<void>;
}

/** Realtime notices about a channel's lifecycle. */
export interface ChannelEvents {
  /** Calls `onDeleted` when the channel is deleted while this device is in it. */
  watchDeleted(channelId: string, onDeleted: () => void): () => void;
}

/** Mirrors the server rule so the button only shows when it would work; the server still decides. */
export function canDeleteChannel(channel: Channel, userId: string): boolean {
  return channel.createdById !== null && channel.createdById === userId;
}

export const CHANNEL_NAME_MAX_LENGTH = 60;

export type ChannelNameCheck = { readonly ok: true; readonly name: string } | { readonly ok: false; readonly reason: string };

export function checkChannelName(input: string): ChannelNameCheck {
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 2) {
    return { ok: false, reason: "Use at least 2 characters." };
  }
  if (name.length > CHANNEL_NAME_MAX_LENGTH) {
    return { ok: false, reason: `Keep it under ${CHANNEL_NAME_MAX_LENGTH} characters.` };
  }
  if (!/[a-z0-9]/i.test(name)) {
    return { ok: false, reason: "Include at least one letter or number." };
  }
  return { ok: true, name };
}

/** Busy channels first, then by how many people are online, then by name. */
export function sortChannels(channels: readonly Channel[]): Channel[] {
  return [...channels].sort(
    (a, b) =>
      Number(b.speaker !== null) - Number(a.speaker !== null) ||
      b.onlineCount - a.onlineCount ||
      a.name.localeCompare(b.name),
  );
}

const CHANNEL_ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

/** Channel ids are lowercase slugs; anything else in a deep link is rejected before it reaches the server. */
export function checkChannelId(value: string): boolean {
  return CHANNEL_ID_PATTERN.test(value);
}
