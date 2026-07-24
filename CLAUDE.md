# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

For codebase conventions (file layout, naming, tests, git workflow, dependency policy, forbidden patterns), see [AGENTS.md](./AGENTS.md). This file holds only Claude-specific guidance.

---

## Commands

All commands run from the repo root unless noted. The monorepo uses `pnpm` + `turbo`.

```bash
# Dev (full app, requires Tauri toolchain)
pnpm tauri:dev

# Type-check everything
pnpm typecheck

# Run all tests
pnpm test

# Run tests for a single package
pnpm --filter @goodboy/core test
pnpm --filter @goodboy/desktop test

# Run a single test file
pnpm --filter @goodboy/core exec vitest run src/providers/claude/adapter.test.ts

# Lint + format check
pnpm lint
pnpm format:check

# Detect dead exports/files
pnpm knip
```

A11y tests are in `apps/desktop/src/__tests__/a11y/` and run separately:

```bash
pnpm --filter @goodboy/desktop test:a11y
```

---

## Architecture overview

```
goodboy/
├── apps/desktop/           # Tauri 2 shell + React UI
│   ├── src-tauri/          # Rust: Tauri commands, SQLite, subprocess spawn
│   └── src/
│       ├── app/            # Global: routing, boot, error boundary, status bar
│       ├── features/       # One directory per product domain (see below)
│       ├── shared/         # Components/hooks/utils used by 2+ features
│       └── store/slices/   # Zustand slices (one package folder per domain)
├── packages/
│   ├── core/               # Provider-agnostic domain logic (no React, no Tauri)
│   ├── db/                 # SQLite schema + queries (better-sqlite3)
│   ├── types/              # Cross-package TypeScript types
│   └── ui/                 # Shadcn-based shared UI components (@goodboy/ui)
└── website/                # Marketing site (standalone, not in pnpm workspace)
```

### Feature domains (`apps/desktop/src/features/`)

Key domains: `workspace`, `session`, `chat`, `providers`, `worktree`, `workflows`, `plans`, `budget`, `skills`, `terminal`, `github`, `settings`, `permissions`.

Each feature is self-contained: `<domain>.ts` holds pure domain types + logic (no React/Zustand), `components/` holds UI, `utils/` holds private helpers.

### Provider adapter pattern (`packages/core/src/providers/`)

Each AI provider implements `ProviderAdapter` from `@goodboy/types`. Adapters live in `packages/core/src/providers/<name>/adapter.ts` and are registered in `registry.ts` via a `createProvider(id, deps)` factory. Adding a new provider means:

1. Create `packages/core/src/providers/<name>/` with `adapter.ts`, `parser.ts`, `cost.ts`, `index.ts`.
2. Add the provider ID to `ProviderId` in `packages/types/src/`.
3. Register in `packages/core/src/providers/registry.ts`.
4. Add a Tauri command in `apps/desktop/src-tauri/` for status detection.
5. Add UI in `apps/desktop/src/features/providers/`.

Contract tests (`adapter.contract.test.ts`) validate the streaming protocol without a real binary; use `StreamChild` mock pattern from existing adapters.

### Store slices (`apps/desktop/src/store/slices/`)

`store.ts` is composition only. Each slice is a package folder (`state.ts`, `types.ts`, one file per action, `select<Thing>.ts`). Never extend the store monolith; add a new slice folder.

### Subprocess environment

macOS GUI apps get a minimal env. `apps/desktop/src-tauri/src/path_env.rs` resolves the real login-shell env and replays it onto spawned processes. Use `command_with_login_env()` for subprocesses that may trigger user git hooks; `command()` (PATH only) for internal git plumbing.

---

## Claude-specific notes

- When editing the store, prefer the slice package convention (see [docs/file-system.md](./docs/file-system.md) → Store slices). Adding a new domain → new slice folder, never extend the monolith.
- When extracting a hook, default to the folder convention (`useFoo/index.ts`); add an `index.test.ts` if behavior is non-trivial.
- Skill files (`.claude/skills/*.md`) and worktrees (`.claude/worktrees/`) are local-only: never commit them.
- `REFACTOR_PLAN.md` and similar planning docs at repo root are gitignored. Keep them out of commits.
- When cutting a release, follow [docs/release.md](./docs/release.md) exactly. Never improvise the steps.
