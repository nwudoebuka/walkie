import { z } from "zod";

const booleanString = z.enum(["true", "false"]).transform((value) => value === "true");

const commaList = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

const PLACEHOLDERS = new Set(["replace-me", "replace-with-a-random-string-of-at-least-32-chars"]);
const notPlaceholder = (value: string): boolean => !PLACEHOLDERS.has(value);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000),
  HOST: z.string().min(1).default("0.0.0.0"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  PROCESS_ROLE: z.enum(["all", "api", "worker"]).default("all"),
  TRUST_PROXY: booleanString.default(false),
  REDIS_URL: z.url(),
  JWT_SECRET: z.string().min(32).refine(notPlaceholder),
  JWT_TTL_SECONDS: z.coerce.number().int().min(60).default(86_400),
  CORS_ORIGINS: commaList.default([]),
  HTTP_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
  TRANSCRIPTION_CONCURRENCY: z.coerce.number().int().min(1).max(64).default(8),
  DEFAULT_CHANNELS: commaList.default(["general"]),
  FLOOR_LEASE_MS: z.coerce.number().int().min(1_000).default(5_000),
  MAX_TRANSMISSION_MS: z.coerce.number().int().min(1_000).default(60_000),
  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(1_000).default(30_000),
  OPENAI_API_KEY: z.string().min(1).refine(notPlaceholder),
  OPENAI_BASE_URL: z.url().default("https://api.openai.com/v1"),
  OPENAI_TRANSCRIPTION_MODEL: z.string().min(1).default("gpt-4o-mini-transcribe"),
  OPENAI_SUMMARY_MODEL: z.string().min(1).default("gpt-4o-mini"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).default(30_000),
  });

export type Env = Readonly<z.infer<typeof envSchema>>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid server environment: ${fields}`);
  }
  return Object.freeze(result.data);
}
