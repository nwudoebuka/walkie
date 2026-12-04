import { catchUpResponseSchema, type CatchUpResponse } from "@walkie/protocol";
import type { HttpClient } from "@core/network/http-client";
import type { CatchUp, CatchUpRepository } from "../domain/catch-up";

export function toCatchUp(dto: CatchUpResponse): CatchUp {
  return {
    channelId: dto.channelId,
    summary: dto.summary,
    highlights: dto.highlights,
    transmissionCount: dto.transmissionCount,
    from: dto.from === null ? null : new Date(dto.from),
    to: dto.to === null ? null : new Date(dto.to),
  };
}

export class HttpCatchUpRepository implements CatchUpRepository {
  constructor(private readonly http: HttpClient) {}

  async summarize(channelId: string, since: Date | null): Promise<CatchUp> {
    const body = since === null ? {} : { since: since.toISOString() };
    const response = await this.http.post(
      `/v1/channels/${encodeURIComponent(channelId)}/catch-up`,
      body,
      catchUpResponseSchema,
    );
    return toCatchUp(response);
  }
}
