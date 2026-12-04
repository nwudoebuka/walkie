import type { HttpClient } from "@core/network/http-client";
import { silentLogger } from "../../../../test-utils/silent-logger";
import type { SessionStorage } from "../secure-session-storage";
import { HttpAuthRepository } from "../http-auth-repository";

class MemoryStorage implements SessionStorage {
  value: string | null = null;
  async read() {
    return this.value;
  }
  async write(value: string) {
    this.value = value;
  }
  async clear() {
    this.value = null;
  }
}

const response = {
  token: "jwt",
  expiresAt: "2026-01-02T12:00:00.000Z",
  user: { id: "u1", name: "Sam" },
};

function setup(now = new Date("2026-01-01T12:00:00Z")) {
  const storage = new MemoryStorage();
  const http: HttpClient = {
    get: jest.fn(),
    post: jest.fn(async (_path, _body, schema) => schema.parse(response)),
    delete: jest.fn(),
  };
  return { storage, http, repository: new HttpAuthRepository(http, storage, silentLogger, () => now) };
}

describe("HttpAuthRepository", () => {
  it("signs in, stores the session and restores it", async () => {
    const { repository, storage, http } = setup();
    const session = await repository.signIn("Sam");

    expect(http.post).toHaveBeenCalledWith("/v1/auth/session", { name: "Sam" }, expect.anything());
    expect(session.user).toEqual({ id: "u1", name: "Sam" });
    expect(storage.value).not.toBeNull();
    await expect(repository.restore()).resolves.toEqual(session);
  });

  it("drops expired or corrupt stored sessions", async () => {
    const expired = setup(new Date("2026-01-03T00:00:00Z"));
    await expired.repository.signIn("Sam");
    await expect(expired.repository.restore()).resolves.toBeNull();
    expect(expired.storage.value).toBeNull();

    const corrupt = setup();
    corrupt.storage.value = "{not json";
    await expect(corrupt.repository.restore()).resolves.toBeNull();
  });
});
