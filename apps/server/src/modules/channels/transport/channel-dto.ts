import type { Channel as ChannelDto, ChannelSummary, User } from "@walkie/protocol";
import type { Channel } from "../domain/channel";

export interface ChannelLiveState {
  readonly onlineCount: number;
  readonly speaker: User | null;
}

export function toChannelDto(channel: Channel): ChannelDto {
  return {
    id: channel.id,
    name: channel.name,
    description: channel.description,
    createdAt: channel.createdAt.toISOString(),
    createdBy: channel.createdBy,
  };
}

export function toChannelSummary(channel: Channel, live: ChannelLiveState): ChannelSummary {
  return { ...toChannelDto(channel), onlineCount: live.onlineCount, speaker: live.speaker };
}
