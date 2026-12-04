import { z } from "zod";
import type { OpenAiClient } from "@core/ai";
import { ValidationFailed } from "@core/errors";
import type { SpeechToText, SpeechToTextInput } from "../ports/transcription-ports";

const MAX_AUDIO_BYTES = 24 * 1024 * 1024;

const responseSchema = z.object({ text: z.string() });

export class OpenAiSpeechToText implements SpeechToText {
  constructor(
    private readonly client: OpenAiClient,
    private readonly model: string,
  ) {}

  async transcribe(input: SpeechToTextInput): Promise<{ readonly text: string }> {
    if (input.audio.byteLength > MAX_AUDIO_BYTES) {
      throw new ValidationFailed("Clip is too large to transcribe");
    }
    const response = await this.client.postForm("/audio/transcriptions", () => {
      const form = new FormData();
      form.append("file", new Blob([input.audio.slice()], { type: input.mimeType }), "clip.wav");
      form.append("model", this.model);
      form.append("response_format", "json");
      return form;
    });
    return responseSchema.parse(response);
  }
}
