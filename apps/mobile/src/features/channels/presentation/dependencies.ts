import { createToken } from "@core/di/container";
import type { ChannelEvents, ChannelRepository } from "../domain/channel";

export const channelRepositoryToken = createToken<ChannelRepository>("ChannelRepository");
export const channelEventsToken = createToken<ChannelEvents>("ChannelEvents");
