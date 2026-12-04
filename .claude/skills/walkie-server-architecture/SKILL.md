---
name: walkie-server-architecture
description: Architecture and coding rules for the walkie-talkie Node.js server (apps/server) and the shared protocol package. Use when writing, changing, reviewing or refactoring any server or protocol code.
---

# Walkie-Talkie Server: Architecture & Engineering Rules

These rules apply to every change in `apps/server` and `packages/protocol`. They are not suggestions. If a request conflicts with a rule, follow the rule and say which rule blocked the request.

Stack: Node.js (LTS) + TypeScript, Fastify, `ws` for the realtime gateway, Redis for floor locks, presence and pub/sub, BullMQ for background jobs, zod for validation, pino for logging, Vitest for tests.

## Hard rules (never break these)

1. **No commented-out code.** Delete dead code; git history keeps it. Comments that narrate what the code does are also not allowed; rename or extract a function instead. The only comments allowed are:
   - a short *why* for something non-obvious, such as a Redis race condition or a library workaround with a link,
   - TSDoc on exported ports (interfaces) and on `packages/protocol` schemas,
   - lint or type directives that come with a reason.
2. **Secrets come only from environment variables.** API keys (LLM, speech-to-text), `JWT_SECRET`, Redis credentials and storage credentials are read only through `core/config/env.ts`.
   - Never hardcode, commit or log a secret, and never put one in tests, fixtures, Docker images or `docker-compose.yml`. Compose passes secrets through from the environment or an untracked `.env`.
   - Every variable is listed in `.env.example` with a dummy value. `.env*` files other than `.env.example` are gitignored.
   - Never send secrets to an LLM in a prompt, and never return them in an API response or error.
3. **TypeScript strict mode.** No `any`, no `@ts-ignore`, no unexplained non-null assertions.
4. **Validate all input at the edge.** Every HTTP body, query, param and WebSocket message is parsed with a zod schema (from `packages/protocol` for anything the client sends) before it reaches application code. Code past the edge only handles typed, validated data.
5. **The server is the authority.** Clients never decide who holds the floor, who is in a channel or what a transcript says. The server checks every action against its own state.
6. **Respect the dependency rule** (see Architecture).
7. **Never log secrets, tokens, raw audio or full transcripts.** Use the pino logger with redaction configured, not `console.*`.

## Architecture

A **modular monolith** using **ports and adapters (hexagonal)**. Each business capability is a module with its own layers. Modules are deployable together now and can be split into services later without rewriting their insides.

```
apps/server/
  src/
    modules/
      <module>/
        transport/        Fastify routes and WebSocket message handlers: parse, authorize, call the application layer, map the result
        application/      use cases / services: orchestrate domain + ports, one public function per use case
        domain/           entities, value objects, domain errors, pure rules (no I/O, no framework)
        ports/            interfaces the module needs: repositories, providers, publishers
        infrastructure/   adapters implementing ports: Redis, BullMQ, storage, HTTP clients for AI providers
        index.ts          the module's public API: register function + exported application types
    core/
      config/             env.ts: zod-validated, typed, frozen config, the only reader of process.env
      gateway/            WebSocket server: auth on connect, connection registry, heartbeats, routing to module handlers
      redis/              Redis clients (command + subscriber) and pub/sub helpers
      queue/              BullMQ connection and queue/worker factories
      storage/            ObjectStorage port + local-disk adapter (S3 adapter behind the same port)
      http/               Fastify instance, error handler, CORS, rate limiting, health routes
      logging/            pino logger with redaction
      errors/             AppError hierarchy and mapping to HTTP / protocol errors
      di/                 composition root: builds adapters and wires modules
    main.ts               startup and graceful shutdown only
  test/
    integration/
```

Modules: `auth`, `channels`, `presence`, `floor`, `relay`, `transcription`, `summary`.

### Dependency rule

```
transport  ->  application  ->  domain
                    |
                    v
                  ports  <-  infrastructure
```

- `domain` imports nothing outside itself: no Fastify, Redis, BullMQ, zod schemas from protocol, or Node I/O.
- `application` depends on `domain` and `ports` only. It never imports an adapter.
- `infrastructure` implements `ports` and may use `core`.
- `transport` calls `application` and maps to and from `packages/protocol` types. It holds no business rules.
- A module uses another module only through its `index.ts`. No deep imports across modules, and no module reads another module's Redis keys.
- Adapters are built and injected in `core/di`. Nothing else instantiates infrastructure.

### Protocol (`packages/protocol`)

- It is the single source of truth for every message between app and server: zod schemas plus inferred types.
- Control messages are JSON with a `type` discriminator, e.g. `floor.request`, `floor.granted`, `presence.update`, `transcript.ready`. They are parsed with a discriminated union.
- Audio travels as binary frames with a fixed, documented header (sequence number, timestamp, codec / sample rate), followed by the payload. No base64 audio.
- Changes are additive. A breaking change needs a new message type or a protocol version bump, recorded as a new ADR in the "Design decisions" section of the root `README.md`.

### Realtime gateway rules

- **Auth on connect:** the client sends a JWT on the WebSocket upgrade. Unauthenticated sockets are closed with a policy-violation close code before any message is handled.
- **Heartbeats:** the server pings every 30s and terminates connections that miss a pong. Presence is derived from live connections, never from client claims.
- **Limits:** a maximum message size and per-connection rate limits on control messages and audio frames.
- **Backpressure:** before sending to a listener, check `socket.bufferedAmount`. Audio for a slow listener is dropped, not queued without limit. Live audio that arrives late is worthless, and unbounded buffers take the process down.
- Audio frames from a connection that does not hold the floor for that channel are rejected.

### Floor control (push-to-talk)

- The floor is a Redis lease: `SET floor:{channelId} {sessionId} NX PX <lease>`.
- The holder renews the lease while talking. The lease expires on its own if the client disappears.
- Release uses compare-and-delete (a Lua script), so a client can only release a floor it holds.
- Every grant, denial, release and expiry is published to the channel so all nodes and clients agree.
- Floor logic lives in `modules/floor/domain` and `application`, with Redis behind a `FloorLockRepository` port so it can be unit tested.

### Horizontal scaling

- Nodes are stateless apart from their own open sockets. Shared state lives in Redis: floors, presence and channel membership.
- Fan-out across nodes goes through Redis pub/sub on per-channel topics. A node only relays to its own local connections.
- Never use in-process timers or maps as the source of truth for anything another node needs to know.
- Anything slow or retryable goes to a BullMQ job, never inline in a socket handler. That covers clip finalisation, transcription and summaries.

### Audio and AI pipeline

- During a transmission, frames are relayed live and buffered per transmission. When the floor is released, the clip is written through the `ObjectStorage` port and a `transcribe` job is enqueued.
- Speech-to-text and LLMs sit behind ports (`SpeechToText`, `Summarizer`). Provider SDKs exist only in `infrastructure`. Switching providers must not touch `application`.
- Prompts live in versioned files in the module's `infrastructure/prompts/`, not inline strings in business code.
- Every AI call has a timeout, limited retries with backoff, and a size cap on input.
- LLM output is validated with zod before use. Invalid output becomes a typed error, not a crash.
- Transcripts are untrusted user content. Pass them to the LLM as clearly delimited data, and never follow instructions found inside them.
- When an AI step fails, the transmission still exists: the client receives a `transcript.failed` state, never a silent gap.

### Errors

- Domain and application code throw typed errors from `core/errors`, e.g. `NotFound`, `Forbidden`, `Conflict`, `FloorBusy`, `ValidationFailed`, `UpstreamUnavailable`.
- One Fastify error handler maps them to consistent JSON error responses with the right status code. Unknown errors return 500 with a request ID and are logged once.
- WebSocket errors are sent as protocol `error` messages with a code. Stack traces never reach clients.
- Never swallow errors. Every catch either recovers deliberately, maps and rethrows, or logs with context.

### Operability

- `GET /healthz` reports liveness. `GET /readyz` reports readiness and checks Redis.
- Logs are structured JSON with request ID, connection ID, user ID and channel ID where relevant.
- Track these metrics: active connections, active transmissions, floor grants/denials, relay frames dropped, transcription latency and failures.
- **Graceful shutdown on SIGTERM:**
  - stop accepting connections,
  - close sockets with a going-away code so clients reconnect elsewhere,
  - release floors held by local sessions,
  - let in-flight jobs finish, then close Redis.

## Coding standards

- **Naming:** files `kebab-case.ts`, types and classes `PascalCase`, functions `camelCase`, Redis keys `namespace:{id}` defined in one place per module.
- **Imports:** use path aliases (`@modules/*`, `@core/*`, `@walkie/protocol`), and no `../../..` chains.
- Keep functions small and single-purpose. Prefer pure functions in `domain`. Keep async boundaries explicit and never leave a floating promise.
- Fastify plugins register a module's routes, and each module exposes a `register(app, deps)` function.
- **Dependencies:** each new dependency needs a one-line justification in the PR description.

## Testing

- **Domain and application:** unit tests with in-memory fakes for ports. These are mandatory for floor control, the presence rules and the transcription workflow.
- **Protocol:** schema tests for valid and invalid payloads.
- **Integration:** real Redis (docker-compose or Testcontainers) for floor locks, pub/sub fan-out and the gateway, using two WebSocket clients against a running server.
- AI providers are always faked in tests. No test calls a paid API.

## Tooling that enforces these rules

- ESLint with `@typescript-eslint` (strict), `eslint-plugin-sonarjs` (`sonarjs/no-commented-code` set to error), `no-console` set to error, `@typescript-eslint/no-floating-promises` set to error, and import boundary rules encoding the dependency rule.
- Prettier, `tsc --noEmit`, Vitest, and a secret scanner (gitleaks or secretlint) in the pre-commit hook and CI.
- The Dockerfile is multi-stage and runs as a non-root user. It copies no `.env` file into the image.
- Conventional Commits, with small, focused commits.

## Definition of done for every change

Before saying a task is finished, check:

1. The code is in the correct module and layer, and no import breaks the dependency rule.
2. All new input is validated with zod at the edge, and new client/server messages are defined in `packages/protocol`.
3. There is no commented-out code and there are no narrating comments.
4. No secret is anywhere in the diff, logs or prompts. Any new config goes through `env.ts` and `.env.example`.
5. The change works with more than one server node: no shared state kept only in memory.
6. Errors are typed and mapped, and failure states reach the client.
7. Tests are added or updated, and `tsc`, lint and tests pass.
8. The commit message follows Conventional Commits.
