import type { Channel as ChannelDto, ChannelSummary } from "@walkie/protocol";
import type { Channel } from "../domain/channel";

export function toChannel(dto: ChannelSummary): Channel {
  return {
    id: dto.id,
    name: dto.name,
    description: dto.description,
    onlineCount: dto.onlineCount,
    speaker: dto.speaker,
    createdById: dto.createdBy?.id ?? null,
  };
}

export function toNewChannel(dto: ChannelDto): Channel {
  return {
    id: dto.id,
    name: dto.name,
    description: dto.description,
    onlineCount: 0,
    speaker: null,
    createdById: dto.createdBy?.id ?? null,
  };
}
