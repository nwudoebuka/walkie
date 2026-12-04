export const transcriptKeys = {
  all: ["transcripts"] as const,
  channel: (channelId: string) => [...transcriptKeys.all, channelId] as const,
};
