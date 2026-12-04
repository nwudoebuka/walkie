import type { Summarizer, SummaryInput, SummaryOutput } from "@modules/summary";
import type { SpeechToText, SpeechToTextInput } from "@modules/transcription";

/** Test double: tests never call a paid AI API. */
export class StubSpeechToText implements SpeechToText {
  transcribe(input: SpeechToTextInput): Promise<{ readonly text: string }> {
    return Promise.resolve({ text: `stub transcript of ${input.durationMs} ms` });
  }
}

/** Test double: tests never call a paid AI API. */
export class StubSummarizer implements Summarizer {
  summarize(input: SummaryInput): Promise<SummaryOutput> {
    const speakers = [...new Set(input.lines.map((line) => line.speaker))];
    return Promise.resolve({ summary: `Stub summary of ${speakers.join(", ")}`, highlights: [] });
  }
}
