import { describe, expect, it } from "vitest";
import { loadEnv } from "@core/config/env";

const valid = {
  REDIS_URL: "redis://localhost:6379",
  JWT_SECRET: "x".repeat(32),
  OPENAI_API_KEY: "test-key",
};

describe("loadEnv", () => {
  it("applies defaults", () => {
    expect(loadEnv(valid)).toMatchObject({
      PORT: 3000,
      LOG_LEVEL: "info",
      PROCESS_ROLE: "all",
      TRUST_PROXY: false,
      CORS_ORIGINS: [],
      TRANSCRIPTION_CONCURRENCY: 8,
      DEFAULT_CHANNELS: ["general"],
    });
  });

  it("names invalid variables without echoing values", () => {
    expect(() => loadEnv({ ...valid, JWT_SECRET: "short" })).toThrow("JWT_SECRET");
    expect(() => loadEnv({ ...valid, JWT_SECRET: "short" })).not.toThrow("short");
  });

  it("rejects the placeholder values from .env.example", () => {
    expect(() => loadEnv({ ...valid, OPENAI_API_KEY: "replace-me" })).toThrow("OPENAI_API_KEY");
    expect(() =>
      loadEnv({ ...valid, JWT_SECRET: "replace-with-a-random-string-of-at-least-32-chars" }),
    ).toThrow("JWT_SECRET");
  });

  it("requires an OpenAI key", () => {
    const withoutKey = { REDIS_URL: valid.REDIS_URL, JWT_SECRET: valid.JWT_SECRET };
    expect(() => loadEnv(withoutKey)).toThrow("OPENAI_API_KEY");
  });
});
