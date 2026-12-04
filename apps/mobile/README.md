# Walkie mobile app

React Native (Expo SDK 58, expo-router) client for the walkie-talkie server. Pick a name, join a channel, **hold the big button to talk**. Everyone on the channel hears you live, every message appears as text a moment later, and **✨ Catch me up** summarises what you missed with an LLM.

## 1. What's in it

| Screen | What it does |
| --- | --- |
| **Sign in** | Guest sign-in with a display name. The session token goes to the iOS Keychain or Android Keystore (`expo-secure-store`) and is restored on launch. |
| **Channels** | Live list: who's talking, how many are online. Refreshes every 15 s and on pull-to-refresh, and lets you create a channel. |
| **Delete** | The creator of a channel sees **Delete** in its header and confirms first. Everyone else in the channel is told it was deleted and sent back to the list. Built-in channels can't be deleted. |
| **Channel** | Who's here (avatars, the speaker highlighted), the transcript feed (live, paginated), **Catch me up**, and the push-to-talk button. |

Push-to-talk details:
- **Server-enforced floor.** The button asks the server for the floor. Only when it's granted does the mic open, and frames stream at 16 kHz PCM16 in 40 ms chunks over the WebSocket.
- **Live playback.** Listeners play frames through a 120 ms jitter buffer.
- **Clear states.** Hold → *Getting the channel…* → **LIVE** with a timer and the 60 s limit → *Sending…*, then the transcript appears.
- **Busy channel.** If someone else is talking you see *Sam has the channel*, and the app never even sends the request.
- **Feel.** Haptics on start, stop and deny. The screen stays awake on a channel. Screen readers announce every state change.
- **Microphone permission.** It's asked for on the first press, not at launch. If it's refused, the app offers a button to open Settings.
- **Reconnects.**
  - The socket reconnects with exponential backoff and jitter, then re-joins the channel.
  - If the connection drops mid-talk, the mic stops.
  - An expired session (WebSocket close code 1008 or HTTP 401) sends you back to sign-in.
- **Audio stays on the phone.** The phone never stores audio, and neither does the server ([ADR-004](../../README.md#adr-004-the-server-never-stores-audio)).

## 2. Run it

### Prerequisites
- Node 24 (`nvm use` at the repo root) and pnpm (`corepack enable pnpm`), then `pnpm install` at the repo root.
- **Xcode** (iOS Simulator or an iPhone) and/or **Android Studio** (emulator or a phone).
- **A development build is required.** Live mic streaming uses `react-native-audio-api`, a native module that Expo Go doesn't include.

### Steps

```sh
cd apps/mobile
cp .env.example .env
```

Point `.env` at a server. The deployed one is easiest:

```sh
EXPO_PUBLIC_API_URL=https://walkie-server.fly.dev
EXPO_PUBLIC_WS_URL=wss://walkie-server.fly.dev/v1/ws
```

To use a local server (`pnpm --filter @walkie/server dev` from the repo root):

| Where the app runs | API URL | WS URL |
| --- | --- | --- |
| iOS Simulator | `http://localhost:3000` | `ws://localhost:3000/v1/ws` |
| Android emulator | `http://10.0.2.2:3000` | `ws://10.0.2.2:3000/v1/ws` |
| Physical phone | `http://<your Mac's LAN IP>:3000` | `ws://<LAN IP>:3000/v1/ws` |

Build and install the dev client. This takes a few minutes the first time, and again after adding a native dependency:

```sh
pnpm ios          # or: pnpm android
```

After that, start the bundler with `pnpm dev` and open the installed **Walkie** app.

`.env` values are inlined at bundle time. After changing them, restart with `pnpm dev --clear`.

### Try it with two people
Run two devices: a simulator plus your phone, or iOS plus Android. Sign in with different names and open the same channel.
1. Hold the button on one and speak. The other plays it live and shows *Sam is talking*.
2. Release. A *Transcribing…* row appears on both, then fills in with the text.
3. Press **✨ Catch me up**.

The iOS Simulator uses your Mac's microphone. Without a second device, run `pnpm --filter @walkie/server simulate --url https://walkie-server.fly.dev --name Sam` while the app is open on `#general`. You'll hear a test tone and see the transmission arrive.

## 3. Architecture

Feature-first Clean Architecture, enforced by ESLint import rules (`packages/eslint-config/mobile.js`):

```
app/                         expo-router routes only: sign-in, index (channels), channel/[channelId]
src/
  features/<feature>/
    domain/                  pure TypeScript: entities, rules, ports (interfaces). No React, Expo or network
    data/                    implements the ports: HTTP and socket adapters, DTO → entity mappers
    presentation/            screens, components, hooks/ (the feature's hooks), query keys, DI tokens
    index.ts                 the feature's public API: the only thing other features may import
  core/                      config (zod env), di, network (HTTP client, realtime client), audio, errors, logging
  shared/                    design tokens and UI kit, pure helpers. Knows nothing about features
  providers/                 composition root (create-container.ts), QueryClient, app lifecycle, guarded navigator
```

| Feature | Responsibility |
| --- | --- |
| `auth` | Guest session, SecureStore persistence, session store (Zustand vanilla store, readable outside React by the HTTP client) |
| `channels` | Channel list, create and delete (TanStack Query), the `channel.deleted` notice, and the channel screen that composes the other features |
| `presence` | Joins the channel over the socket, re-joins after reconnects, lists members |
| `ptt` | The push-to-talk **state machine** (`domain/ptt-machine.ts`), the floor gateway that streams the mic and plays incoming audio, and the button |
| `transcripts` | Paginated history (`useInfiniteQuery`) kept live by writing socket events straight into the query cache |
| `catch-up` | The LLM summary, as a mutation: each summary is a fresh, paid call the user asks for |

### State
- **Server state: TanStack Query.** Channels use `useQuery` with a 15 s refetch, and refetch when the app returns to the foreground via `focusManager`. Transcripts use `useInfiniteQuery`. Catch-up and create-channel use `useMutation`. Query keys live in each feature's `query-keys.ts`. Retries skip 4xx errors.
- **Realtime state.** Socket messages are parsed with the shared `@walkie/protocol` zod schemas in `core/network`, then mapped to domain events in each feature's `data/`. Transcript events update the query cache with `setQueryData`; nothing refetches.
- **Push-to-talk.** An explicit state machine: `idle → requesting → talking → releasing → idle`, plus `listening(speaker)` and `denied(reason)`.
  - The transition function is pure and returns the side effects to run (`requestFloor`, `startStreaming`, …).
  - A small controller runs them, and React subscribes with `useSyncExternalStore`.
  - Edge cases are covered by tests, e.g. releasing before the grant arrives, the server ending your turn, mic failure, and connection loss.
- **Audio never touches React.** Mic → PCM16 → protocol frame → `sendBinary`, and socket → decode → jitter-buffered playback, all inside `core/audio` and the ptt `data/` layer.

### Dependency injection
`core/di` provides a small typed container: `createToken<T>()`, `Container.bind`, and the `useDependency(token)` hook. Each feature declares its own tokens. `src/providers/create-container.ts` is the single composition root that builds the concrete adapters.

The root lives in `providers/` rather than `core/di` because the lint rules forbid `core` from importing features. Tests bind fakes to the same tokens.

### Security
- No secrets ship in the app. Only `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WS_URL`, validated at startup in `core/config/env.ts`. OpenAI keys stay on the server.
- Tokens are kept in SecureStore, never AsyncStorage, and never logged.
- Deep-link channel ids are validated before they reach the server.

## 4. Scripts and tests

```sh
pnpm typecheck    # tsc --noEmit (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes)
pnpm lint         # ESLint: layering rules, hooks rules, no console, no commented-out code
pnpm test         # Jest (jest-expo) + React Native Testing Library
pnpm doctor       # expo-doctor
```

Tests live in a `__tests__/` folder beside the code they cover, e.g. `src/features/auth/presentation/__tests__/sign-in-screen.test.tsx`. Shared fakes and helpers are in `src/test-utils/`.

There are 76 tests:
- **Domain:** the push-to-talk machine, plus session, channel and transcript rules.
- **Core:** PCM conversion and resampling, and backoff.
- **Realtime client:** parsing, backoff reconnects, no reconnect after 1008, and sends only while open.
- **HTTP client:** auth header, error mapping and schema validation.
- **Gateways:** frame encoding with sequence numbers and timestamps, playback of others' audio, and re-join after reconnect.
- **Screens and flows:** sign-in, the push-to-talk panel (talk flow, busy channel, mic refused), and channel deletion (confirm, refused, deleted by someone else), against a fake DI container.

None of them use real network, audio or native modules.

## 5. Known limits and next steps

| Limit | Next step |
| --- | --- |
| Audio only plays while the app is in the foreground | iOS background audio mode plus an Android foreground service. The audio library's config plugin supports both; they're switched off in `app.config.ts` until the UX is designed |
| Nobody is notified of messages while the app is closed | Push notifications for "you were mentioned" or "N new messages" |
| PCM16 at 16 kHz is about 256 kbit/s per speaker | Opus encoding, or WebRTC/LiveKit for the media path ([ADR-002](../../README.md#adr-002-pcm-over-websocket-instead-of-webrtc)) |
| No hardware PTT or Bluetooth headset button | Map media-button events to press and release |
| Echo on speakerphone depends on the platform | Voice processing is on (`iosVoiceProcessing`, Android `voiceCommunication`); tune per device |
| Guests can join any channel | Real accounts and private channels |
