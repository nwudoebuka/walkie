import { createToken } from "@core/di/container";
import type { TranscriptEvents, TranscriptRepository } from "../domain/transmission";

export const transcriptRepositoryToken = createToken<TranscriptRepository>("TranscriptRepository");
export const transcriptEventsToken = createToken<TranscriptEvents>("TranscriptEvents");
