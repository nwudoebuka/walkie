import { z } from "zod";

const envSchema = z.object({
  apiUrl: z.url(),
  wsUrl: z.url(),
});

export type AppConfig = Readonly<z.infer<typeof envSchema>>;

const result = envSchema.safeParse({
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  wsUrl: process.env.EXPO_PUBLIC_WS_URL,
});

if (!result.success) {
  const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
  throw new Error(`Invalid app config (check .env against .env.example): ${fields}`);
}

export const config: AppConfig = Object.freeze(result.data);
