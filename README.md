# Walkie

A push-to-talk walkie-talkie app. Pick a name, join a channel and **hold the button to talk**: everyone on the channel hears you live. Every transmission is transcribed a moment later, and **✨ Catch me up** summarises what you missed with an LLM.

- **Live server:** `https://walkie-server.fly.dev` (WebSocket: `wss://walkie-server.fly.dev/v1/ws`)

## Screenshot

<p align="center">
  <img src="screenshots/channel-screen.png" alt="A channel screen on Android: two people online, the Catch me up button, a live transcript feed and the HOLD push-to-talk button" width="320">
</p>

---

## Contents

1. [Features](#1-features)
2. [Repository layout](#2-repository-layout)
3. [Architecture](#3-architecture)
4. [Getting started](#4-getting-started)
5. [Configuration](#5-configuration)
6. [Scripts, tests and CI](#6-scripts-tests-and-ci)
7. [Deployment](#7-deployment)
8. [Design decisions](#8-design-decisions)
9. [Known limits and next steps](#9-known-limits-and-next-steps)
10. [Further reading](#10-further-reading)

---

## 1. Features

| Feature | What it does |
| --- | --- |
| **Guest sign-in** | Pick a display name and get a JWT session. The app keeps it in the iOS Keychain or Android Keystore and restores it on launch. |
| **Channels** | Live list showing who's talking and how many people are online. Anyone can create a channel; only its creator can delete it. The built-in `general` channel can't be deleted. |
| **Presence** | Avatars of who's in the channel, with the current speaker highlighted. |
| **Push-to-talk** | Hold to talk. The server grants the floor to one person at a time, and audio streams live to every listener. |
| **Transcripts** | Every transmission is transcribed by speech-to-text and appears in a live, paginated feed. |
| **Catch me up** | An LLM summary of recent traffic in the channel, with highlights. |
| **Resilience** | Reconnects with backoff, re-joins the channel, stops the mic if the connection drops, and sends you back to sign-in when the session expires. |
| **Privacy** | Audio is never stored, on the phone or on the server. Transcripts are the lasting record. |

---

## 2. Repository layout

A pnpm workspace with Turborepo.

| Path | What it is |
| --- | --- |
| [`apps/mobile`](apps/mobile) | React Native app: Expo SDK 58 dev build, expo-router, TanStack Query, Zustand, react-native-audio-api |
| [`apps/server`](apps/server) | Node.js + TypeScript server: Fastify, WebSocket (`ws`), Redis, BullMQ, OpenAI |
| [`packages/protocol`](packages/protocol) | Shared zod schemas: every HTTP payload, WebSocket message and the binary audio frame. The contract between app and server |
| [`packages/tsconfig`](packages/tsconfig) | Shared strict TypeScript settings |
| [`packages/eslint-config`](packages/eslint-config) | Shared lint rules, including each app's layer boundaries |
| [`screenshots`](screenshots) | App screenshots used in this README |
| [`deploy/redis`](deploy/redis) | The production Redis on Fly: Dockerfile, start script and `fly.toml` |
| [`fly.toml`](fly.toml) | The production server on Fly |
| [`docker-compose.yml`](docker-compose.yml) | Local Redis, or the whole backend in Docker |
| [`.github/workflows`](.github/workflows) | CI (typecheck, lint, test) and a manual deploy button |
| [`.claude/skills`](.claude/skills) | The architecture and coding rules for each app |

---

## 3. Architecture

### Overview

```
 ┌──────────────┐   HTTPS (REST)        ┌──────────────────────────────┐
 │  Mobile app  │ ────────────────────▶ │  walkie-server  [api] × N    │──┐
 │  (Expo / RN) │   WSS (JSON + binary  │  Fastify + WebSocket gateway │  │
 └──────────────┘ ◀──────────────────▶ └──────────────────────────────┘  │   ┌─────────┐
                     audio frames)                                       ├──▶│  Redis  │
                                        ┌──────────────────────────────┐  │   └─────────┘
                                        │  walkie-server  [worker]     │──┘
                                        │  catch-up summaries (BullMQ) │
                                        └──────────────────────────────┘
                                         api + worker ──HTTPS──▶ OpenAI
```

- **Mobile app:** the client. It holds no authority: the server decides who may talk and what was said.
- **API processes:** serve REST and the WebSocket gateway, relay live audio and run transcription. They are stateless apart from their own open sockets, so you can run as many as you like.
- **Worker process:** runs the catch-up summary jobs from the BullMQ queue. It takes no public traffic.
- **Redis:** the shared state. It holds floor leases, presence, channels, transcripts (7 days) and the job queue, and carries pub/sub fan-out between API nodes. It never holds audio.
- **OpenAI:** speech-to-text (`gpt-4o-mini-transcribe`) and summaries (`gpt-4o-mini`), called only from the server.

### Code structure

Both apps use a layered, feature-sliced structure. ESLint import rules enforce the layer boundaries, so a violation fails CI.

**Server: modular monolith with ports and adapters.** Modules: `auth`, `channels`, `presence`, `floor`, `relay`, `transcription`, `summary`. Each one has:

| Layer | Contents |
| --- | --- |
| `domain/` | Pure rules, no I/O |
| `application/` | Use cases |
| `ports/` | Interfaces the module needs (repositories, providers) |
| `infrastructure/` | Redis, BullMQ and OpenAI adapters |
| `transport/` | HTTP routes, socket handlers, protocol mapping |

Modules talk to each other only through their `index.ts`. `core/` holds config, the WebSocket gateway, HTTP, Redis, queues, errors, logging, metrics and the composition root.

**Mobile: feature-first Clean Architecture.** Features: `auth`, `channels`, `presence`, `ptt` (push-to-talk), `transcripts`, `catch-up`. Each one has:

| Layer | Contents |
| --- | --- |
| `domain/` | Pure TypeScript: entities, rules, interfaces, the push-to-talk state machine |
| `data/` | HTTP and socket adapters, DTO → entity mappers |
| `presentation/` | Screens and components, `hooks/` for the feature's hooks, `dependencies.ts` for DI tokens |

Tests sit in a `__tests__/` folder beside the code they cover. `src/providers/create-container.ts` is the single composition root that builds the real implementations; screens reach them through a small typed DI container, and tests swap in fakes.

**Shared:** `@walkie/protocol` is the only runtime code both apps share. Business rules are not shared on purpose: the server's copy is the real check, and the app's copy only shapes the UI (for example, showing **Delete** only to a channel's creator).

### Push-to-talk and floor control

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

- **The floor is a Redis lease**, taken with `SET NX PX`. While the speaker talks, each audio frame renews the lease. If the speaker goes silent or disappears, the lease expires and the floor is released for everyone. Release uses a Lua compare-and-delete, so only the holder can release it.
- **On the phone**, push-to-talk is an explicit state machine: `idle → requesting → talking → releasing → idle`, plus `listening(speaker)` and `denied(reason)`. The mic opens only after `floor.granted`. If you release before the grant arrives, the release is queued.

### Audio

- **Format:** PCM signed 16-bit, mono, 16 kHz, in 40 ms frames. Each binary WebSocket message has a 12-byte header (version, codec, sample rate, sequence number, ms since start), followed by the audio.
- **Relay:** the server accepts frames only from the floor holder and relays them unchanged to every other member on every node. A listener whose socket is backed up has frames dropped rather than queued, because late live audio is worthless.
- **Playback:** the app plays frames through a 120 ms jitter buffer, and skips ahead if it falls more than 600 ms behind.
- **Audio never enters React state.** It flows from mic to socket and from socket to speaker inside the audio and data layers. React only sees push-to-talk state changes.

### Transcription and catch-up

- **Transcription:** when the floor is released, the speaker's API process sends the clip it buffered in memory straight to speech-to-text and then drops it. Members get `transmission.created`, then `transcript.ready` or `transcript.failed`, so there is never a silent gap. It runs in the background with a concurrency cap, so it never blocks live audio.
- **Catch me up:** `POST /v1/channels/:id/catch-up` enqueues a BullMQ job. The worker reads recent transcripts within a size budget and sends them to the LLM as clearly delimited data, never as instructions. It uses a versioned prompt and validates the output with zod.

### Scaling

- No shared state lives in process memory. Floors, presence, channels and transcripts are in Redis.
- Events and audio fan out through Redis pub/sub on per-channel topics. Each node delivers only to its own sockets.
- Every heartbeat (30 s) refreshes this node's presence entries and reaps floors whose holder vanished, so each release is announced exactly once, even after a node crash.

### Reliability

- **Graceful shutdown:** the server stops accepting sockets, ends local transmissions, closes sockets with code 1001 so clients reconnect elsewhere, waits for in-flight transcriptions, then closes queues and Redis.
- **Client reconnects:** exponential backoff with jitter, then re-join. A rejected session (close code 1008 or HTTP 401) returns the user to sign-in.
- **AI calls:** timeouts, limited retries and size caps. Invalid LLM output becomes a typed error, not a crash.

### Security

- **Secrets only on the server:** `JWT_SECRET`, `OPENAI_API_KEY` and `REDIS_URL`, read from the environment and validated in `core/config/env.ts`. The app ships only two public URLs (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_WS_URL`).
- **Tokens:** session tokens are stored in `expo-secure-store` and never logged. Logs are structured, with secrets redacted.
- **Input:** every HTTP body and WebSocket message is validated with zod at the edge.
- **Limits:** per-IP HTTP rate limiting shared through Redis, per-connection limits on control messages and audio frames, and a maximum message size.
- **Network:** Redis is reachable only on Fly's private network and requires a password.

### Observability

- `GET /healthz` reports liveness. `GET /readyz` reports readiness and checks Redis.
- `GET /metrics` exposes Prometheus metrics: connections, transmissions, floor grants and denials, dropped frames, transcription latency and failures.
- Logs are JSON (pino), with request, connection, user and channel IDs.

---

## 4. Getting started

### Prerequisites

| Tool | Notes |
| --- | --- |
| Node.js 22.18+ | 24 recommended. `nvm use` at the repo root reads `.nvmrc` |
| pnpm | `corepack enable pnpm` |
| Docker | Runs Redis locally. A local Redis 7+ also works |
| OpenAI API key | The server won't start without one |
| Xcode and/or Android Studio | For the mobile development build |

### Run the server locally

From the repo root:

```sh
nvm use
corepack enable pnpm
pnpm install
cp apps/server/.env.example apps/server/.env   # then set JWT_SECRET (32+ chars) and OPENAI_API_KEY
docker compose up -d redis
pnpm --filter @walkie/server dev
curl localhost:3000/readyz
```

To run the whole backend in Docker instead: `docker compose up --build`.

### Run the mobile app

The app needs a **development build**: live audio uses a native module that Expo Go doesn't include.

```sh
cd apps/mobile
cp .env.example .env
```

Point `.env` at a server. The deployed one is easiest:

```sh
EXPO_PUBLIC_API_URL=https://walkie-server.fly.dev
EXPO_PUBLIC_WS_URL=wss://walkie-server.fly.dev/v1/ws
```

For a local server:

| Where the app runs | API URL | WS URL |
| --- | --- | --- |
| iOS Simulator | `http://localhost:3000` | `ws://localhost:3000/v1/ws` |
| Android emulator | `http://10.0.2.2:3000` | `ws://10.0.2.2:3000/v1/ws` |
| Physical phone | `http://<your computer's LAN IP>:3000` | `ws://<LAN IP>:3000/v1/ws` |

Build and install the dev client. It takes a few minutes the first time, and again after adding a native dependency:

```sh
pnpm ios        # or: pnpm android
```

After that, start the bundler with `pnpm dev` and open the installed **Walkie** app. `.env` values are inlined at bundle time, so restart with `pnpm dev --clear` after changing them.

### Try it

1. Open the app on two devices (a simulator and a phone, or iOS and Android) with different names, in the same channel.
2. Hold the button on one and speak. The other plays it live and shows who is talking.
3. Release. A *Transcribing…* row appears on both, then fills in with the text.
4. Press **✨ Catch me up**.

With only one device, run a scripted speaker while the app is open on `#general`:

```sh
pnpm --filter @walkie/server simulate --url https://walkie-server.fly.dev --name Sam
```

You'll hear a test tone and see the transmission and its transcript arrive.

---

## 5. Configuration

All configuration comes from environment variables. Each app reads them in exactly one file, `src/core/config/env.ts`, validates them with zod at startup and fails fast with a clear error. `.env` files are gitignored; every variable is listed in `.env.example` with a placeholder.

**Server** (`apps/server/.env`). The important ones:

| Variable | Default | Purpose |
| --- | --- | --- |
| `REDIS_URL` | **required** | Redis connection |
| `JWT_SECRET` | **required** | Signs session tokens. At least 32 characters |
| `OPENAI_API_KEY` | **required** | Speech-to-text and summaries. Server-side only |
| `PROCESS_ROLE` | `all` | `api`, `worker`, or `all` for local development |
| `DEFAULT_CHANNELS` | `general` | Channels created at startup if missing |
| `FLOOR_LEASE_MS` | `5000` | A silent or vanished speaker loses the floor after this long |
| `MAX_TRANSMISSION_MS` | `60000` | Hard cap on one transmission |
| `HEARTBEAT_INTERVAL_MS` | `30000` | WebSocket ping, presence refresh and floor reaping |

The full list, with rate limits, models and timeouts: [apps/server/README.md § 3](apps/server/README.md#3-configuration-reference).

**Mobile** (`apps/mobile/.env`): only `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WS_URL`. Anything in `EXPO_PUBLIC_*` is built into the app bundle and can be extracted, so it must never hold a secret.

---

## 6. Scripts, tests and CI

From the repo root, through Turborepo:

```sh
pnpm dev          # run every app in watch mode
pnpm build
pnpm typecheck    # tsc --noEmit, strict
pnpm lint         # ESLint, including layer boundaries, no console, no commented-out code
pnpm test
```

| Suite | Count | What it covers |
| --- | --- | --- |
| Server (Vitest) | 56, plus 7 against real Redis | Floor control, presence, transmissions, transcription, summaries, env validation; the full server over HTTP and with two real WebSocket clients; channel deletion |
| Mobile (Jest + React Native Testing Library) | 76 | The push-to-talk state machine and domain rules, PCM conversion, the HTTP and realtime clients, gateways, and screens against a fake DI container |
| Protocol (Vitest) | 6 | Valid and invalid payloads, audio frame encoding |

- `pnpm --filter @walkie/server test:redis` runs the Redis tests against `redis://localhost:6379` (start it with `docker compose up -d redis`). Without Redis they are skipped.
- No test calls a paid AI API: tests use stub providers.
- **CI** (`.github/workflows/ci.yml`) runs on pushes to `main` and on pull requests: `typecheck`, `lint` and `test` (with a Redis service, so the Redis tests run too), plus a secret scan.

---

## 7. Deployment

Production runs on Fly.io in Amsterdam (`ams`) as two apps:

| Fly app | Runs | Reachable from |
| --- | --- | --- |
| `walkie-server` | The server image as two process groups: `api` × 2 (public at `https://walkie-server.fly.dev`) and `worker` × 1 | Internet (api only) |
| `walkie-redis` | Redis 7 with a password, append-only persistence and `noeviction`, data on a Fly volume | Fly private network only |

```sh
fly deploy                                     # the server, from the repo root
fly deploy --config deploy/redis/fly.toml      # Redis, rarely needed
```

Secrets are set with `fly secrets set` and never go in the repo. You can also deploy from GitHub Actions with the manual **Deploy server** workflow.

Step-by-step setup, troubleshooting, production notes and the path to AWS: [apps/server/DEPLOYMENT.md](apps/server/DEPLOYMENT.md).

---

## 8. Design decisions

Short records of the main choices: context, decision and consequences.

### ADR-001: Monorepo with pnpm workspaces and Turborepo

**Context.** The app and the server share a protocol that must never drift, and both need the same strict TypeScript and lint setup.

**Decision.** One repository with pnpm workspaces: `apps/mobile`, `apps/server` and shared packages. Turborepo runs scripts across them with caching.

**Consequences.**
- A protocol change breaks the typecheck of both apps until both are updated.
- One install, one CI pipeline, one place for rules.

### ADR-002: PCM over WebSocket instead of WebRTC

**Context.** Push-to-talk has one speaker per channel at a time, and the server must enforce the floor and transcribe what is said. WebRTC (for example LiveKit) brings an SFU, TURN servers and its own signalling.

**Decision.** Stream raw PCM16 frames over the same authenticated WebSocket that carries control messages. The server relays them and buffers the clip for transcription.

**Consequences.**
- One connection, one auth path, and the server sees every frame, so it can reject audio from anyone who doesn't hold the floor.
- Simple to run: no media servers.
- TCP adds latency under packet loss, and uncompressed audio costs about 256 kbit/s per speaker. Fine for push-to-talk; Opus encoding or WebRTC is the upgrade for scale.

### ADR-003: Floor control with a Redis lease

**Context.** Exactly one person may talk in a channel, across several server nodes, and a speaker who crashes must not hold the floor forever.

**Decision.** The floor is a Redis key taken with `SET floor:{channel} {session} NX PX <lease>`. The holder's audio renews the lease. Release and renew are Lua scripts that check the holder first (compare-and-delete). A heartbeat reaps expired floors and announces the release exactly once.

**Consequences.**
- Atomic and correct across nodes with no extra infrastructure.
- A vanished speaker loses the floor within `FLOOR_LEASE_MS` (5 s).
- Floor logic sits behind a `FloorLockRepository` port, so it is unit tested with an in-memory fake and integration tested against real Redis.

### ADR-004: The server never stores audio

**Context.** Transcription needs the audio after a transmission ends. Keeping clips means object storage, retention rules and personal data at rest. A short-lived Redis buffer (15-minute TTL) was built first and rejected: audio would still be stored on the server, even if briefly.

**Decision.** The speaker's server process already holds the clip in memory while it relays it live. On release it sends that memory straight to speech-to-text and drops it. Audio is never written to Redis, disk or object storage. Transcripts are the lasting record.

**Consequences.**
- No object storage to run or pay for, and data minimisation by design. The server is still the authority on what was said.
- Transcription runs in the API process, not on the job queue: a deliberate exception to the "slow work goes to BullMQ" rule, because the queue would need the audio stored somewhere. It runs in the background with a concurrency cap and a bounded waiting list, makes up to 2 attempts and is drained on graceful shutdown.
- If an API process crashes mid-transcription, that transcript is lost.
- People who weren't connected get the transcript and Catch me up, but can't hear the audio.
- Audio is still sent to the speech-to-text provider, whose retention terms apply.
- Next steps: streaming speech-to-text, or on-device transcription (the only route compatible with end-to-end encryption).

### ADR-005: Host on Fly.io, with a documented path to AWS

**Context.** The server needs long-lived WebSockets with TLS, more than one API node, a worker, and Redis with persistence. The realistic choices were Fly.io and AWS (ECS Fargate + ALB + ElastiCache). AWS App Runner was ruled out because it doesn't support WebSockets.

**Decision.** Deploy on Fly.io: `walkie-server` (process groups `api` and `worker`) and a private `walkie-redis`, in `ams`. Fly gives TLS, `wss://` and long-lived connections with no setup, and costs roughly $10–15 a month. The AWS setup would cost roughly $50–90 a month.

**Consequences.**
- A working public URL, with the whole setup readable in `fly.toml` and `deploy/redis/`.
- Redis is a single machine with a volume: fine for a demo, while production needs a managed Redis with a replica.
- Nothing in the code depends on Fly. Moving to AWS means new infrastructure files only: see [DEPLOYMENT.md § Running on AWS instead](apps/server/DEPLOYMENT.md#running-on-aws-instead).

### ADR-006: Mobile audio with react-native-audio-api, PCM16 at 16 kHz

**Context.** The app must stream the microphone while the button is held and play others live. `expo-audio` records to files, which suits upload, not streaming. The options were a PCM capture module plus a separate player, a full WebRTC stack, or one library for both directions.

**Decision.** Use `react-native-audio-api` (a Web Audio API for React Native) for both directions.
- **Capture:** float buffers, resampled to 16 kHz if needed, converted to PCM16 and sent as 40 ms protocol frames.
- **Playback:** frames scheduled back to back on an `AudioContext` clock behind a 120 ms jitter buffer, skipping ahead past 600 ms of lag.
- **Echo and speaker:** platform echo cancellation is on, and the iOS session is play-and-record with the loudspeaker as default.

**Consequences.**
- One native dependency, and the wire format is exactly what the server transcribes.
- Requires a development build; Expo Go can't run it.
- Audio frames never enter React state.

**Protocol changes** are additive. A breaking change needs a new message type or a protocol version bump, recorded here as a new ADR.

---

## 9. Known limits and next steps

| Limit | Next step |
| --- | --- |
| Guests can join any channel | Real accounts and private channels |
| Audio plays only while the app is in the foreground | iOS background audio and an Android foreground service |
| No notifications while the app is closed | Push notifications for mentions or new messages |
| People who weren't connected can't hear past audio | Optional, opt-in clip storage, or keep relying on transcripts |
| A crash mid-transcription loses that transcript | Streaming speech-to-text |
| About 256 kbit/s per speaker | Opus encoding, or WebRTC for the media path |
| Transcripts are kept 7 days in Redis | A real database for history |
| Redis is a single machine | Managed Redis with a replica |
| No hardware PTT or Bluetooth headset button | Map media-button events to press and release |

---

## 10. Further reading

| Document | Contents |
| --- | --- |
| [apps/server/README.md](apps/server/README.md) | Server setup step by step, full configuration, the HTTP and WebSocket API reference, the audio frame format, testing, Postman |
| [apps/server/DEPLOYMENT.md](apps/server/DEPLOYMENT.md) | Fly.io setup, day-to-day operations, troubleshooting, AWS alternative and costs |
| [apps/server/postman](apps/server/postman) | Postman collection, environment and a sample clip |
| [apps/mobile/README.md](apps/mobile/README.md) | Mobile screens, run steps, architecture, state, tests and limits |
| [.claude/skills](.claude/skills) | The architecture and coding rules each app follows |
