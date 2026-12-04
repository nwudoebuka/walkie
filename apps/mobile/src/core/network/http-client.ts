import { errorResponseSchema } from "@walkie/protocol";
import { z } from "zod";
import { AppError, errorKindForStatus } from "@core/errors/app-error";

export interface HttpClient {
  get<S extends z.ZodType>(path: string, schema: S): Promise<z.infer<S>>;
  post<S extends z.ZodType>(path: string, body: unknown, schema: S): Promise<z.infer<S>>;
  /** For endpoints that answer with no body, e.g. 204. */
  delete(path: string): Promise<void>;
}

export interface HttpClientOptions {
  readonly baseUrl: string;
  readonly getToken: () => string | null;
  readonly onUnauthorized: () => void;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 15_000;

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.length === 0) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request<S extends z.ZodType>(method: string, path: string, body: unknown, schema: S) {
    const headers: Record<string, string> = { accept: "application/json" };
    const token = options.getToken();
    if (token !== null) {
      headers.authorization = `Bearer ${token}`;
    }
    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(`${options.baseUrl}${path}`, {
        method,
        headers,
        signal: controller.signal,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw controller.signal.aborted
        ? new AppError("timeout", "Request timed out")
        : new AppError("network", "Network request failed");
    } finally {
      clearTimeout(timer);
    }

    const payload = await readJson(response);
    if (!response.ok) {
      if (response.status === 401) {
        options.onUnauthorized();
      }
      const parsedError = errorResponseSchema.safeParse(payload);
      const message = parsedError.success ? parsedError.data.error.message : `HTTP ${response.status}`;
      throw new AppError(errorKindForStatus(response.status), message, response.status);
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError("server", "Unexpected response from the server", response.status);
    }
    return parsed.data as z.infer<S>;
  }

  return {
    get: (path, schema) => request("GET", path, undefined, schema),
    post: (path, body, schema) => request("POST", path, body, schema),
    delete: async (path) => {
      await request("DELETE", path, undefined, z.unknown());
    },
  };
}
