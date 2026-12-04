import type { Channel } from "../domain/channel";

export interface ChannelRepository {
  /** Stores the channel unless one with the same id exists. Returns false if it already existed. */
  create(channel: Channel): Promise<boolean>;
  get(id: string): Promise<Channel | null>;
  list(): Promise<Channel[]>;
  /** Returns false if the channel did not exist. */
  delete(id: string): Promise<boolean>;
}
