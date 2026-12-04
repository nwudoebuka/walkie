export const channelKeys = {
  all: ["channels"] as const,
  list: () => [...channelKeys.all, "list"] as const,
  detail: (channelId: string) => [...channelKeys.all, "detail", channelId] as const,
};
