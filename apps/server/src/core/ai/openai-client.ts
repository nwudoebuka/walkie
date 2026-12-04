import { UpstreamUnavailable } from "@core/errors";

interface OpenAiClientOptions {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
}

const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504]);
const BASE_BACKOFF_MS = 500;

class RetryableError extends Error {}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Minimal OpenAI HTTP client: per-attempt timeout, bounded retries with exponential backoff. */
export class OpenAiClient {
  constructor(private readonly options: OpenAiClientOptions) {}

  async postJson(path: string, body: unknown): Promise<unknown> {
    return this.send(path, () => ({
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
  }

  async postForm(path: string, buildForm: () => FormData): Promise<unknown> {
    return this.send(path, () => ({ headers: {}, body: buildForm() }));
  }

  private async send(
    path: string,
    buildRequest: () => { headers: Record<string, string>; body: string | FormData },
  ): Promise<unknown> {
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt += 1) {
      try {
        return await this.attempt(path, buildRequest());
      } catch (error) {
        lastError = error;
        if (!(error instanceof RetryableError) || attempt === this.options.maxAttempts) {
          break;
        }
        await sleep(BASE_BACKOFF_MS * 2 ** (attempt - 1));
      }
    }
    throw new UpstreamUnavailable("AI provider request failed", {
      cause: lastError instanceof Error ? lastError.message : "unknown",
    });
  }

  private async attempt(path: string, request: { headers: Record<string, string>; body: string | FormData }): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`${this.options.baseUrl}${path}`, {
        method: "POST",
        headers: { ...request.headers, authorization: `Bearer ${this.options.apiKey}` },
        body: request.body,
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
    } catch (error) {
      throw new RetryableError(error instanceof Error ? error.name : "network error");
    }
    if (RETRYABLE_STATUS.has(response.status)) {
      throw new RetryableError(`HTTP ${response.status}`);
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
  }
}
