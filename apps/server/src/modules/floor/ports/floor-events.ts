import type { FloorHolder, FloorReleaseReason } from "../domain/floor";

export interface FloorEvents {
  taken(channelId: string, holder: FloorHolder): Promise<void>;
  released(channelId: string, holder: FloorHolder, reason: FloorReleaseReason): Promise<void>;
  denied(channelId: string, holder: FloorHolder | null): Promise<void>;
}
