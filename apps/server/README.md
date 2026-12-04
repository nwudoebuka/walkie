# Walkie server

Node.js + TypeScript backend for the Walkie push-to-talk app. It provides:

- **Realtime push-to-talk over WebSocket**: channels, presence, server-enforced floor control (one speaker at a time) and live relay of PCM audio frames to every listener.
- **HTTP API**: guest auth, channels, floor and presence state, a transcript timeline, and upload of a recorded clip as the fallback to live streaming.
- **AI layer**: every transmission is transcribed as soon as the speaker releases. `POST /catch-up` summarises recent traffic with an LLM on a background worker.
- **The server never stores audio.** Audio is relayed live, and the finished clip goes from the speaker's server process straight to speech-to-text in memory. It is never written to Redis, disk or object storage, and is dropped as soon as the call returns. Transcripts are the lasting record. Replay is the mobile app's job: each phone keeps the audio it received.

Stack: Fastify 5, `@fastify/websocket` (ws), Redis (ioredis) for floor leases, presence and pub/sub, BullMQ for background jobs, zod, pino and Vitest. Speech-to-text and catch-up summaries use the OpenAI API, so the server needs an OpenAI API key to run.

---

## 1. Prerequisites

| Tool | Version | How to check / install |
| --- | --- | --- |
| Node.js | 22.18+ (24 recommended) | `node -v`. With nvm: `nvm install 24 && nvm use` at the repo root (reads `.nvmrc`) |
| pnpm | 12 | `pnpm -v`. Install with `corepack enable pnpm` |
| Docker | any recent version | `docker -v`. Used to run Redis. A locally installed Redis 7+ also works |
| OpenAI API key | n/a | Create one at platform.openai.com → API keys. The server refuses to start without one |

## 2. Step by step: get the server running

Run every command from the **repo root** (`walkie/`) unless a step says otherwise.

**Step 1: Use the right Node version.**

```sh
nvm use            # switches to Node 24 from .nvmrc
node -v            # must print v22.18 or newer
```

**Step 2: Install dependencies** (once, and again after pulling dependency changes).

```sh
corepack enable pnpm
pnpm install
```

**Step 3: Create your environment file.**

```sh
cp apps/server/.env.example apps/server/.env
```

**Step 4: Fill in the two secrets** in `apps/server/.env`. Never commit this file; it is gitignored.

```sh
openssl rand -base64 48      # copy the output into JWT_SECRET=
```

```dotenv
JWT_SECRET=<the random string you just generated>
OPENAI_API_KEY=<your OpenAI API key>
```

The server rejects the placeholder values from `.env.example`. If you forget this step, it exits with `Invalid server environment: JWT_SECRET, OPENAI_API_KEY`. Leave the other variables at their defaults for local development.

**Step 5: Start Redis.**

```sh
docker compose up -d redis
docker compose ps            # redis should show "healthy"
```

**Step 6: Start the server.**

```sh
pnpm --filter @walkie/server dev
```

When it is up, the log shows `"msg":"walkie server listening"` with the address, e.g. `http://0.0.0.0:3000`. The server reloads automatically when you change code. Stop it with `Ctrl+C`; that runs the graceful shutdown.

**Step 7: Check that it works.**

```sh
curl localhost:3000/healthz   # {"status":"ok"}
curl localhost:3000/readyz    # {"status":"ready","checks":{"redis":"ok"}}
```

**Step 8: Try the full push-to-talk flow** in a second terminal, while the server keeps running.

```sh
pnpm --filter @walkie/server simulate --name Sam
```

You should see `session.ready`, `channel.joined`, `floor.granted`, `floor.released`, `transmission.created` and finally `transcript.ready` or `transcript.failed`. Then explore the HTTP API with Postman (section 5).

### Simulate a speaker without the mobile app

```sh
pnpm --filter @walkie/server simulate --name Sam --channel general --seconds 2
```

The script creates a session and joins the channel. It then takes the floor, streams 2 seconds of a 440 Hz tone as real binary audio frames, releases the floor and prints every server message until `transcript.ready` arrives. Run it while a phone or Postman is connected to the same channel to see and hear the relay. The audio is a pure tone, so OpenAI usually returns an empty or near-empty transcript. That is expected; record real speech in the mobile app or upload a spoken WAV to see real text.

### Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Invalid server environment: …` | The variables named are missing or still placeholders in `apps/server/.env` (step 4) |
| `Dependency "redis" is not reachable` | Redis isn't running or `REDIS_URL` is wrong (step 5) |
| `EADDRINUSE :::3000` | Something else uses port 3000. Stop it, or set `PORT=3001` |
| `transcript.failed` for every clip | The OpenAI key is invalid, out of credit or rate-limited. The API log shows `transcription failed` with the error |
| Engine or syntax errors on install or start | Old Node version; repeat step 1 |

### Other ways to run it

**Everything in Docker** (server + Redis). Steps 3–4 are still needed, because the container reads `apps/server/.env` at runtime:

```sh
docker compose up --build
```

The image is multi-stage, runs as the non-root `node` user and contains no `.env`. Compose runs Redis with append-only persistence and `noeviction` (the same settings production needs), with its data in the `redis-data` volume.

**Production build:**

```sh
pnpm --filter @walkie/server build                                   # bundles to apps/server/dist/main.js
cd apps/server && node --env-file=.env dist/main.js                  # or export the variables in your environment
```

**Server and mobile together:** `pnpm dev` at the repo root runs the server and the Expo Metro bundler through Turborepo.

## 3. Configuration reference

All configuration comes from environment variables. They are validated at startup by `src/core/config/env.ts`, the only file that reads `process.env`. Secrets are never committed: `.env` is gitignored and `.env.example` holds placeholders only.

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | HTTP and WebSocket listener |
| `LOG_LEVEL` | `info` | `fatal` … `trace`, or `silent` |
| `PROCESS_ROLE` | `all` | `api` serves HTTP and WebSocket. `worker` runs only the catch-up summary worker (plus `/healthz`, `/readyz`, `/metrics`). `all` does both, for local development. Transcription always runs in the process that received the audio |
| `TRUST_PROXY` | `false` | Set to `true` behind a load balancer, so rate limiting and logs use the client IP from `X-Forwarded-For` |
| `REDIS_URL` | **required** | e.g. `redis://localhost:6379` |
| `JWT_SECRET` | **required** | At least 32 characters, not the placeholder |
| `JWT_TTL_SECONDS` | `86400` | Token lifetime |
| `CORS_ORIGINS` | empty (CORS off) | Comma-separated browser origins, or `*`. The mobile app and Postman don't need CORS |
| `HTTP_RATE_LIMIT_PER_MINUTE` | `120` | Per IP, shared across nodes through Redis |
| `TRANSCRIPTION_CONCURRENCY` | `8` | Transcriptions running at once per process. Up to 10× this many clips wait in memory; beyond that a clip fails at once (`transcript.failed`) rather than letting memory grow |
| `DEFAULT_CHANNELS` | `general` | Created at startup if missing |
| `FLOOR_LEASE_MS` | `5000` | Floor lease. A silent or vanished speaker loses the floor after this long |
| `MAX_TRANSMISSION_MS` | `60000` | Hard cap on one transmission |
| `HEARTBEAT_INTERVAL_MS` | `30000` | WebSocket ping, presence refresh and floor reaping |
| `OPENAI_API_KEY` | **required** | Server-side only. Never sent to clients, logs or prompts |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Any OpenAI-compatible endpoint |
| `OPENAI_TRANSCRIPTION_MODEL` | `gpt-4o-mini-transcribe` | Speech-to-text model |
| `OPENAI_SUMMARY_MODEL` | `gpt-4o-mini` | Catch-up model |
| `AI_TIMEOUT_MS` | `30000` | Per-request timeout for AI calls |

## 4. Testing

```sh
pnpm --filter @walkie/server test        # unit + HTTP + WebSocket integration (no Redis needed)
pnpm --filter @walkie/server test:redis  # Lua scripts, presence and pub/sub against a real Redis
pnpm --filter @walkie/server typecheck
pnpm --filter @walkie/server lint
```

- **Unit tests** cover the floor-control rules (exclusive grant, holder-only release, lease expiry, reaping exactly once), presence (dedupe, crashed-node pruning), the transmission lifecycle (relay, duplicate frames, idle expiry, max duration), transcription (success, final failure becomes `transcript.failed`), summaries (budgeting, prompt-injection framing, invalid LLM output) and env validation.
- **Integration tests** start the real server on a random port, with in-memory adapters in place of Redis and BullMQ. They drive it over HTTP and with two real WebSocket clients: auth rejection (close code 1008), presence, a full push-to-talk exchange with live audio and a transcript, disconnect mid-transmission, and graceful shutdown (close code 1001).
- **Redis tests** (`test:redis`) run the actual Lua scripts, presence and pub/sub against Redis. Set `REDIS_URL_TEST` to point them elsewhere. Without Redis they are skipped.
- No test calls a paid AI API. Tests use stub providers from `test/support/stub-ai.ts`, or stub `fetch`. The running server always uses OpenAI.

## 5. Testing the API with Postman

Files in [`apps/server/postman`](postman):

| File | What it is |
| --- | --- |
| `walkie.postman_collection.json` | Every HTTP endpoint, grouped and documented, with test scripts |
| `walkie-local.postman_environment.json` | `baseUrl`, `wsUrl`, `channelId` and more for a local server |
| `sample-clip.wav` | 1 s, 16 kHz mono PCM clip for the upload request |

### Import and run

1. In Postman: **Import** → select the collection and the environment file. Pick **Walkie Local** as the active environment.
2. Start the server (section 2).
3. Run **Auth → Create guest session**. Its test script stores `token` and `userId` in the environment. All other requests use collection-level Bearer auth with `{{token}}`.
4. Explore in this order:
   - **Channels → List channels**: `general` exists by default.
   - **Channels → Create channel**: stores the new `channelId`.
   - **Transmissions → Upload clip**: in *Body → binary*, choose `apps/server/postman/sample-clip.wav`. Returns `202` with `status: "transcribing"` and stores `transmissionId`. The sample is a pure tone, so expect an empty transcript; upload your own spoken WAV (PCM, mono or stereo) to see real text.
   - **Transmissions → Get transmission**: re-send until `status` is `ready`, or `failed` if the AI provider is down.
   - **AI → Catch me up**: summary of the last hour. Optional body: `{ "since": "2026-12-02T09:00:00Z" }`.
5. To run everything at once, use **Run collection**. The upload step needs the file selected first, so run it once by hand.

### WebSocket (realtime) in Postman

Postman supports WebSocket requests, but they can't be saved in a v2.1 collection file, so create one by hand:

1. **New → WebSocket**. URL: `{{wsUrl}}?token={{token}}`. Alternatively, use `{{wsUrl}}` with the header `Authorization: Bearer {{token}}`.
2. **Connect.** The first message is `session.ready`. A missing or invalid token closes the socket with code **1008**.
3. Send these as **Text** messages, in order:

```json
{ "type": "join", "channelId": "general" }
```
```json
{ "type": "floor.request", "channelId": "general" }
```
```json
{ "type": "floor.release", "channelId": "general" }
```
```json
{ "type": "leave", "channelId": "general" }
```

Open a second WebSocket tab with a token for another name, or run `pnpm --filter @walkie/server simulate`, to see what the other listeners receive. Postman can't easily send binary audio frames, so use the simulator or the mobile app for live audio. The upload endpoint covers the audio pipeline from Postman.

## 6. API reference

### HTTP

All `/v1` routes except `POST /v1/auth/session` require `Authorization: Bearer <token>`.

Every error response has this shape:

```json
{ "error": { "code": "validation_failed", "message": "Invalid request body", "requestId": "…", "details": [] } }
```

| Method | Path | Purpose | Success |
| --- | --- | --- | --- |
| GET | `/healthz` | Liveness | 200 |
| GET | `/readyz` | Readiness (Redis reachable, not shutting down) | 200 / 503 |
| GET | `/metrics` | Prometheus metrics for this node | 200 |
| POST | `/v1/auth/session` | `{ name }` → `{ token, expiresAt, user }` | 201 |
| GET | `/v1/me` | Current user | 200 |
| GET | `/v1/channels` | Channels with `onlineCount` and `speaker` | 200 |
| POST | `/v1/channels` | `{ name, description? }`. The id is a slug of the name | 201 / 409 |
| GET | `/v1/channels/:channelId` | One channel with live state | 200 / 404 |
| DELETE | `/v1/channels/:channelId` | Creator only; built-in channels can't be deleted. Members get `channel.deleted` and the history is removed | 204 / 403 / 404 |
| GET | `/v1/channels/:channelId/presence` | Connected users | 200 |
| GET | `/v1/channels/:channelId/floor` | Current speaker, transmission and grant time | 200 |
| GET | `/v1/channels/:channelId/transmissions?limit=&before=` | Timeline, newest first, paged | 200 |
| POST | `/v1/channels/:channelId/transmissions` | Raw `audio/wav` body (PCM, ≤ 10 MB, ≤ `MAX_TRANSMISSION_MS`) | 202 |
| GET | `/v1/channels/:channelId/transmissions/:id` | One transmission with its transcript | 200 |
| POST | `/v1/channels/:channelId/catch-up` | `{ since? }` → `{ summary, highlights, transmissionCount, from, to }` | 200 / 503 |

### WebSocket: `GET /v1/ws`

Authenticate with `?token=` or an `Authorization: Bearer` header. Control messages are JSON with a `type` field. Audio goes in binary messages. Every schema is defined in [`packages/protocol`](../../packages/protocol/src).

**Client → server**

| `type` | Fields | Meaning |
| --- | --- | --- |
| `join` | `channelId` | Join a channel. A connection is in one channel at a time |
| `leave` | `channelId` | Leave it |
| `floor.request` | `channelId` | Push-to-talk pressed |
| `floor.release` | `channelId` | Push-to-talk released |

**Server → client**

| `type` | To | Meaning |
| --- | --- | --- |
| `session.ready` | you | Authenticated. Carries `sessionId` and `user` |
| `channel.joined` / `channel.left` | you | Snapshot of `users` and `speaker` on join |
| `channel.deleted` | channel | The creator deleted the channel. Leave it; members who don't are removed on the next heartbeat |
| `presence.update` | channel | Member list changed |
| `floor.granted` | you | Start streaming. Includes `transmissionId` and `maxDurationMs` |
| `floor.denied` | you | `reason`: `busy` (with `speaker`) or `not_in_channel` |
| `floor.taken` | channel | `speaker` started talking |
| `floor.released` | channel | `reason`: `released`, `expired`, `max_duration`, `disconnected`, `left` or `shutdown` |
| `transmission.created` | channel | A clip was stored and is being transcribed |
| `transcript.ready` / `transcript.failed` | channel | Final state of the transcript |
| `error` | you | `code` and `message`. No stack traces |

**Binary audio frame** (little-endian, 12-byte header):

| Offset | Size | Field |
| --- | --- | --- |
| 0 | 1 | version (`1`) |
| 1 | 1 | codec (`1` = PCM signed 16-bit mono) |
| 2 | 2 | sample rate (8000, 16000, 24000 or 48000) |
| 4 | 4 | sequence number, starting at 0 for each transmission |
| 8 | 4 | ms since the transmission started |
| 12 | n | payload, at most 32 KiB, even length |

The server relays frames only from the floor holder, unchanged, to every other member of the channel on every node. A listener whose socket buffer is over 256 KiB has frames dropped rather than queued, because late live audio is worthless. Connection limits: control messages 20/s (burst 40) and audio frames 75/s (burst 150).

### Push-to-talk sequence

```
Alice                         Server (any node)                  Bob
  | floor.request ──────────▶ | SET floor:{ch} NX PX lease        |
  | ◀────────── floor.granted | ── floor.taken ─────────────────▶ |
  | ══ binary frames ═══════▶ | renew lease ─ relay ═══════════▶ | (plays live)
  | floor.release ──────────▶ | compare-and-delete lease          |
  |                           | ── floor.released ──────────────▶ |
  |                           | WAV in memory → speech-to-text    |
  |                           | ── transmission.created ────────▶ |
  |                           | (audio dropped, never stored)     |
  | ◀── transcript.ready ──── | ── transcript.ready ────────────▶ |
```

## 7. Deploying

Production runs on Fly.io (`walkie-server`, region `ams`) with a private Redis app. Step-by-step guide: [DEPLOYMENT.md](DEPLOYMENT.md).

## 8. How the code is organised

The server is a modular monolith using ports and adapters, following the [server architecture skill](../../.claude/skills/walkie-server-architecture/SKILL.md).

```
src/
  core/        config/env.ts, gateway (WebSocket edge, channel hub), http, redis, queue (BullMQ),
               ai (OpenAI HTTP client), errors, logging, metrics, di (composition root)
  modules/
    auth/          JWT guest sessions
    channels/      channel catalogue
    presence/      who is connected (Redis sorted set with expiry scores)
    floor/         the push-to-talk lease (Lua: acquire / renew / compare-and-delete / reap)
    relay/         live transmissions: frame validation, fan-out, lease renewal, idle and max timers
    transcription/ in-memory speech-to-text with a concurrency cap, transcript timeline
    summary/       catch-up: transcript budgeting, versioned prompt, validated LLM output
```

Each module has `domain/` (pure rules), `application/` (use cases), `ports/` (interfaces), `infrastructure/` (Redis, BullMQ and OpenAI adapters) and `transport/` (routes, socket handlers, protocol mapping). ESLint enforces the dependency rule: domain imports nothing, application imports only domain, ports and `core/errors`, and modules talk to each other only through their `index.ts`.

**Multi-node behaviour.** Nodes keep no shared state in memory. Floors, presence, channels and transmissions live in Redis. Events and audio fan out through Redis pub/sub on per-channel topics, and each node delivers only to its own sockets. Every heartbeat refreshes this node's presence entries and reaps floors whose holder vanished, so the release is announced exactly once.

**Graceful shutdown (SIGTERM/SIGINT).** The server stops accepting sockets, ends local transmissions (`floor.released` with reason `shutdown`), closes sockets with code 1001 so clients reconnect elsewhere, waits for in-flight transcriptions, closes the workers and queues, and then closes Redis.

**Separate API and worker processes.** In production run the same image twice: `PROCESS_ROLE=api` behind the load balancer and `PROCESS_ROLE=worker` with no public traffic for catch-up summaries. Transcription stays on the API process so audio never has to be handed to another process; it runs in the background with a concurrency cap, so it never blocks live audio. Redis must use `maxmemory-policy noeviction` (required by BullMQ) and persistence (AOF), because channels and transcripts live there.

**Known limits of this version.** Guests can join any channel. Someone who wasn't connected during a transmission gets its transcript but cannot hear it. If an API process crashes mid-transcription, that transcript is lost (the transmission stays `transcribing`); streaming speech-to-text is the next step. Transmissions are kept in Redis for 7 days, and a real database would come next.
