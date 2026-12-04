import { Conflict, Forbidden, NotFound, ValidationFailed } from "@core/errors";
import {
  canDeleteChannel,
  channelIdFromName,
  displayNameFromId,
  type Channel,
  type ChannelCreator,
} from "../domain/channel";
import type { ChannelRepository } from "../ports/channel-repository";

interface CreateChannelInput {
  readonly name: string;
  readonly description: string | null;
}

export class ChannelService {
  constructor(
    private readonly repository: ChannelRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async create(input: CreateChannelInput, creator: ChannelCreator): Promise<Channel> {
    const id = channelIdFromName(input.name);
    if (id.length === 0) {
      throw new ValidationFailed("Channel name must contain letters or digits");
    }
    const channel: Channel = {
      id,
      name: input.name,
      description: input.description,
      createdAt: this.now(),
      createdBy: creator,
    };
    if (!(await this.repository.create(channel))) {
      throw new Conflict(`Channel ${id} already exists`);
    }
    return channel;
  }

  async get(id: string): Promise<Channel> {
    const channel = await this.repository.get(id);
    if (channel === null) {
      throw new NotFound(`Channel ${id} not found`);
    }
    return channel;
  }

  async assertExists(id: string): Promise<void> {
    await this.get(id);
  }

  async exists(id: string): Promise<boolean> {
    return (await this.repository.get(id)) !== null;
  }

  async delete(id: string, requester: ChannelCreator): Promise<void> {
    const channel = await this.get(id);
    if (!canDeleteChannel(channel, requester.id)) {
      throw new Forbidden(
        channel.createdBy === null ? "Built-in channels can't be deleted" : "Only the channel's creator can delete it",
      );
    }
    if (!(await this.repository.delete(id))) {
      throw new NotFound(`Channel ${id} not found`);
    }
  }

  async list(): Promise<Channel[]> {
    return this.repository.list();
  }

  async ensureDefaults(ids: readonly string[]): Promise<void> {
    for (const rawId of ids) {
      const id = channelIdFromName(rawId);
      if (id.length === 0) {
        continue;
      }
      await this.repository.create({
        id,
        name: displayNameFromId(id),
        description: null,
        createdAt: this.now(),
        createdBy: null,
      });
    }
  }
}
