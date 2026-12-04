---
name: "walkie-mobile-architecture"
description: "Architecture and coding rules for the React Native (Expo) walkie-talkie mobile app. Use when writing, changing, reviewing or refactoring any code in the mobile app."
---

# Walkie-Talkie Mobile App: Architecture & Engineering Rules

These rules apply to every change in `apps/mobile`. They are not suggestions. If a request conflicts with a rule, follow the rule and say which rule blocked the request.

## Hard rules (never break these)

1. **No commented-out code.** Delete dead code; git history keeps it. This covers disabled lines, old implementations, debug statements turned into comments, and commented JSX. Comments that narrate what the code does are also not allowed; rename or extract a function instead. The only comments allowed are:
   - a short *why* for something non-obvious, such as a platform workaround with a link to the issue,
   - TSDoc on exported interfaces in `domain/` and `core/`,
   - lint or type directives that come with a reason, e.g. `// @ts-expect-error <reason>`.
2. **Secrets come only from environment variables.** Never hardcode or commit an API key, token, password, private URL credential or signing key, and never put one in source, `app.json`, fixtures or tests.
   - **Secrets never ship in the mobile app at all.** Anything in the JS bundle can be extracted, including `EXPO_PUBLIC_*` values. LLM, transcription and other third-party keys stay on the server and are read from `process.env` there. The app calls our server, never the provider directly.
   - The app may read only non-secret config from `EXPO_PUBLIC_*` variables, e.g. `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WS_URL`.
   - Every variable is listed in `.env.example` with a dummy value. `.env*` files other than `.env.example` are gitignored.
   - Build-time secrets (signing, store credentials) live in EAS secrets or CI secrets, never in the repo.
   - Auth tokens received at runtime are stored with `expo-secure-store`, never AsyncStorage.
3. **TypeScript strict mode.** No `any`, no non-null assertions (`!`) unless a comment explains why, and no `@ts-ignore`.
4. **Respect the dependency rule** (see Architecture). A layer never imports from a layer above it.
5. **Never log secrets, tokens, audio payloads or personal data.** Use the `logger` in `core/logging`, not `console.*`.

## Architecture

Feature-first Clean Architecture: each feature is a vertical slice split into three layers. Cross-cutting infrastructure lives in `core/`, and reusable UI and helpers live in `shared/`.

```
apps/mobile/
  app/                         expo-router routes ONLY: thin files that render a feature screen
    _layout.tsx
    index.tsx
    channel/[channelId].tsx
  src/
    features/
      <feature>/
        domain/                entities, value objects, repository interfaces, use cases (pure TS)
          __tests__/           unit tests for this layer
        data/                  repository implementations, DTOs, mappers, API/socket adapters
          __tests__/
        presentation/          screens, components, feature stores, dependencies.ts (DI tokens)
          hooks/               the feature's hooks (view models), one per file: use-*.ts
            __tests__/         tests for those hooks
          __tests__/           screen and component tests
        index.ts               the feature's public API: the only file other features may import
    core/
      config/                  env.ts: zod-validated, typed config
      di/                      DI container, tokens and useDependency (the composition root is providers/create-container.ts)
      network/                 http client, realtime (WebSocket) transport with reconnect + backoff
        hooks/                 hooks over core services, e.g. use-connection-status.ts
      audio/                   AudioCapture / AudioPlayback interfaces + native implementations
      logging/                 logger
      errors/                  AppError types and error mapping
    shared/
      ui/                      design-system components (Button, Text, Screen, tokens)
      hooks/                   generic hooks with no feature knowledge
      lib/                     pure utilities
    providers/                 AppProviders, composition root (create-container.ts), QueryClient
      hooks/                   app-wide hooks, e.g. use-app-lifecycle.ts
    test-utils/                shared fakes and render helpers for tests (never imported by app code)
  packages/protocol (repo root) shared zod schemas + types for client/server messages
```

Expected features: `auth`, `channels`, `presence`, `ptt` (push-to-talk and floor control), `transcripts`, `catch-up` (AI summary).

### Dependency rule

```
presentation  ->  domain  <-  data
      \              ^             /
       ----------  core / shared ---
```

- `domain` imports nothing from React, React Native, Expo, `data`, `presentation` or any network/storage library. It is pure TypeScript and must be testable without mocks of native modules.
- `data` implements `domain` interfaces. It may use `core` (transport, http, audio) and `packages/protocol`. It maps DTOs to domain entities; DTOs never leave `data`.
- `presentation` uses domain use cases and entities through hooks. It never imports from `data` directly. Implementations are reached through the DI container.
- A feature imports another feature only through that feature's `index.ts`. Deep imports like `features/x/data/...` from outside `x` are forbidden.
- `shared` knows nothing about features. `core` knows nothing about features.
- Route files in `app/` contain no logic: they read params and render a screen from a feature.

### State management

- **Server state:** TanStack Query, e.g. channel lists, transcript history and summaries. Query keys come from a per-feature `queryKeys.ts`.
- **Realtime state:** socket events are parsed with `packages/protocol` schemas in `data/`. Presence, floor holder and new transcripts are then pushed into the query cache or a feature Zustand store.
- **Client/UI state:** local `useState` first. Zustand only for state shared across screens within a feature.
- **Audio frames never enter React state or a store.** They flow from capture to transport, and from transport to playback, inside `core/audio` and `core/network`. React only sees state transitions.
- **Push-to-talk is an explicit state machine** in `features/ptt/domain`: `idle -> requesting -> talking -> releasing -> idle`, plus `listening(speakerId)` and `denied`. The UI renders from the state; it never infers state from flags.

### Dependency injection

- `core/di/container.ts` is the single composition root. It builds the concrete implementations: socket transport, audio capture/playback, and repositories.
- Presentation hooks get dependencies via `useContainer()`. Nothing else calls `new` on an infrastructure class.
- Tests swap the container for fakes that implement the same domain interfaces.

### Configuration

- `core/config/env.ts` reads each variable by its full static name, e.g. `process.env.EXPO_PUBLIC_API_URL`. Expo only inlines static references, so don't destructure `process.env`.
- It validates the variables with zod at startup and exports a frozen typed `config` object. Missing or invalid config fails fast with a clear error.
- No other file reads `process.env`.

### Errors

- Infrastructure errors are mapped to typed `AppError`s in `data/`. Raw network or native errors never reach the UI.
- Never swallow errors. Every catch either recovers deliberately, maps and rethrows, or reports through the logger.
- Every user-facing failure has a visible state: permission denied, offline, reconnecting, channel busy, transcription failed.

## Coding standards

- **Naming:** components and types `PascalCase`, hooks `useX`, files `kebab-case.ts(x)`, one exported component per file.
- **File layout:**
  - **Hooks:** every hook (`use-*.ts`) lives in a `hooks/` folder inside the directory it belongs to, never loose next to components. Examples: `features/channels/presentation/hooks/use-channels.ts`, `core/network/hooks/use-connection-status.ts`, `providers/hooks/use-app-lifecycle.ts`.
  - **Tests:** every test lives in a `__tests__/` folder inside the directory of the file it covers, named `*.test.ts(x)`. Examples: `domain/__tests__/channel.test.ts`, `presentation/__tests__/sign-in-screen.test.tsx`. A hook's test goes in `hooks/__tests__/`, e.g. `presentation/hooks/__tests__/use-channel-deletion.test.tsx`.
  - Keep `__tests__/` inside the layer folder rather than once per feature, so the layer's import-boundary lint rules also apply to its tests.
  - Shared fakes and helpers live in `src/test-utils/`, not in `__tests__/`.
- **Imports:** use path aliases (`@features/*`, `@core/*`, `@shared/*`), no `../../..` chains, and no barrel files except each feature's `index.ts`.
- **Components:** function components only. Keep them presentational where possible: logic lives in the feature hook, and the component renders props. Split any component over about 150 lines.
- **Styling:** use tokens from `shared/ui` (spacing, color, typography). No magic numbers or hex colors inline.
- **Lists:** use `FlashList` for transcripts and channel lists.
- **Accessibility:** every pressable has `accessibilityRole` and `accessibilityLabel`. The PTT button announces its state changes. Touch targets are at least 44pt.
- **Platform code:** use `*.ios.ts` / `*.android.ts` files or `Platform.select` inside `core/`, never scattered through features.
- **Permissions:** request the microphone only when the user first tries to talk, and handle denied and blocked with a path to Settings.
- **Native config:** set the iOS audio session to play-and-record with speaker as default. Microphone usage strings and Android permissions are declared in `app.config.ts`.
- **Dependencies:** prefer Expo SDK modules. Any new native dependency needs a one-line justification in the PR description and must work in a dev build.

## Testing

- **Domain:** use cases and the PTT state machine have unit tests (Jest). These are mandatory.
- **Data:** mappers and protocol parsing have unit tests, including invalid payloads.
- **Presentation:** key screens are tested with React Native Testing Library against a fake container. Test behaviour, not implementation.
- No real network, audio or timers in unit tests. Use fakes and Jest fake timers.
- Place tests in `__tests__/` and hooks in `hooks/` as described under Coding standards. Jest matches `src/**/*.test.ts?(x)`, so no config change is needed for new folders.

## Tooling that enforces these rules

- ESLint with `@typescript-eslint` (strict), `eslint-plugin-sonarjs` (`sonarjs/no-commented-code` set to error), `no-console` set to error, and import boundary rules (`eslint-plugin-boundaries` or `import/no-restricted-paths`) encoding the dependency rule.
- Prettier for formatting; never hand-format against it.
- A secret scanner (gitleaks or secretlint) in the pre-commit hook and in CI.
- `tsc --noEmit`, lint and tests run in CI on every PR.
- Conventional Commits (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`), with small, focused commits.

## Definition of done for every change

Before saying a task is finished, check:

1. The code is in the correct feature and layer, and no import breaks the dependency rule. Hooks are in `hooks/` and tests are in `__tests__/`.
2. There is no commented-out code and there are no narrating comments.
3. No secret is anywhere in the diff. Any new config goes through `env.ts` and `.env.example`, and server-side keys stay on the server.
4. Types are strict: no `any`, `@ts-ignore` or unexplained `!`.
5. Loading, error, empty and permission states are handled in the UI.
6. Tests are added or updated, and `tsc`, lint and tests pass.
7. The commit message follows Conventional Commits.
