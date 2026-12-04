import { channelResponseSchema, channelSummarySchema, listChannelsResponseSchema } from "@walkie/protocol";
import { z } from "zod";
import type { HttpClient } from "@core/network/http-client";
import type { Channel, ChannelRepository, NewChannel } from "../domain/channel";
import { toChannel, toNewChannel } from "./channel-mapper";

const channelSummaryResponseSchema = z.object({ channel: channelSummarySchema });

export class HttpChannelRepository implements ChannelRepository {
  constructor(private readonly http: HttpClient) {}

  async list(): Promise<readonly Channel[]> {
    const response = await this.http.get("/v1/channels", listChannelsResponseSchema);
    return response.channels.map(toChannel);
  }

  async get(channelId: string): Promise<Channel> {
    const response = await this.http.get(`/v1/channels/${encodeURIComponent(channelId)}`, channelSummaryResponseSchema);
    return toChannel(response.channel);
  }

  async create(channel: NewChannel): Promise<Channel> {
    const response = await this.http.post("/v1/channels", channel, channelResponseSchema);
    return toNewChannel(response.channel);
  }

  async delete(channelId: string): Promise<void> {
    await this.http.delete(`/v1/channels/${encodeURIComponent(channelId)}`);
  }
}
