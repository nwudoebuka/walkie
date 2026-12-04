export interface ChannelCreator {
  readonly id: string;
  readonly name: string;
}

export interface Channel {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly createdAt: Date;
  readonly createdBy: ChannelCreator | null;
}

const MAX_ID_LENGTH = 40;

/** Only the person who created a channel may delete it; built-in channels have no creator and are permanent. */
export function canDeleteChannel(channel: Channel, userId: string): boolean {
  return channel.createdBy !== null && channel.createdBy.id === userId;
}

export function channelIdFromName(name: string): string {
  return name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_ID_LENGTH)
    .replace(/-+$/g, "");
}

export function displayNameFromId(id: string): string {
  return id
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
