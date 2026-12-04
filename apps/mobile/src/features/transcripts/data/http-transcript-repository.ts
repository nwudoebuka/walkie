import { listTransmissionsResponseSchema } from "@walkie/protocol";
import type { HttpClient } from "@core/network/http-client";
import type { TranscriptRepository, TransmissionPage } from "../domain/transmission";
import { toTransmission } from "./transmission-mapper";

const PAGE_SIZE = 20;

export class HttpTranscriptRepository implements TranscriptRepository {
  constructor(private readonly http: HttpClient) {}

  async list(channelId: string, before: string | null): Promise<TransmissionPage> {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (before !== null) {
      query.set("before", before);
    }
    const response = await this.http.get(
      `/v1/channels/${encodeURIComponent(channelId)}/transmissions?${query.toString()}`,
      listTransmissionsResponseSchema,
    );
    return { items: response.transmissions.map(toTransmission), nextBefore: response.nextBefore };
  }
}
