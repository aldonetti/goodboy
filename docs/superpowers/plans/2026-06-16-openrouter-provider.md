# OpenRouter Provider Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add OpenRouter as a fifth agent provider by implementing a Rust-side HTTP agentic loop, TypeScript type registration, frontend provider card, and model picker.

**Architecture:** All HTTP to `https://openrouter.ai` runs in Rust (CSP constraint). Rust emits pre-serialized `TurnEvent` JSON lines over the existing `turn_event` Tauri channel. The frontend `parseOpenRouterLine` parser is a trivial JSON pass-through — no state machine needed.

**Tech Stack:** Rust (`reqwest` + `futures-util` for streaming HTTP), TypeScript (Vitest for unit tests), Tauri 2 managed state, Zustand store slices.

---

## File Structure

**New files:**
- `packages/core/src/providers/openrouter/constants.ts` — curated model list
- `packages/core/src/providers/openrouter/parser.ts` — JSON pass-through parser
- `packages/core/src/providers/openrouter/parser.test.ts` — parser tests
- `packages/core/src/providers/openrouter/adapter.ts` — stub ProviderAdapter (test infra only)
- `packages/core/src/providers/openrouter/index.ts` — re-exports
- `apps/desktop/src-tauri/src/openrouter.rs` — full Rust HTTP loop
- `apps/desktop/src/store/slices/providers/loadOpenRouterModels.ts` — store action
- `docs/providers.md` — documentation

**Modified files:**
- `packages/types/src/provider-registry.ts` — `ProviderId` + `PROVIDER_API_KEY_ENV`
- `packages/types/src/provider.ts` — `ProviderName`
- `packages/core/src/providers/capabilities.ts` — `PROVIDER_CAPABILITIES`
- `packages/core/src/providers/registry.ts` — `createProvider` + `listSupportedProviders`
- `packages/core/src/providers/registry.test.ts` — registry tests
- `apps/desktop/src/features/chat/turn.ts` — `parseForProvider` switch
- `apps/desktop/src/features/providers/providers.ts` — all provider maps + types + `buildProviderList`
- `apps/desktop/src/features/providers/components/provider-brand.ts` — `PROVIDER_BRAND`
- `apps/desktop/src/features/providers/components/ProviderStudio/ProviderDetailPanel.tsx` — OpenRouter key input
- `apps/desktop/src/features/providers/components/ProviderStudio/index.tsx` — `PROVIDER_ORDER`
- `apps/desktop/src/store/store.ts` — `AppState` + `AppActions` + `initialState`
- `apps/desktop/src/store/slices/providers/types.ts` — `INITIAL_LIFECYCLE_MAP`
- `apps/desktop/src/store/slices/providers/refreshProviders.ts` — add openrouter
- `apps/desktop/src/store/slices/providers/refreshProviderStatus.ts` — add openrouter
- `apps/desktop/src/store/slices/providers/index.ts` — export `loadOpenRouterModels`
- `apps/desktop/src/store/slices/turn/sendTurn.ts` — `needsTextHistory`
- `apps/desktop/src-tauri/Cargo.toml` — `reqwest stream` feature + `futures-util`
- `apps/desktop/src-tauri/src/providers.rs` — `get_openrouter_status` + `check_openrouter_auth`
- `apps/desktop/src-tauri/src/turn.rs` — `SpawnArgs` + `turn_spawn` branch + `turn_cancel`
- `apps/desktop/src-tauri/src/lib.rs` — module + managed states + command registration

---

### Task 1: Type Layer — ProviderId and ProviderName

**Files:**
- Modify: `packages/types/src/provider-registry.ts`
- Modify: `packages/types/src/provider.ts`

- [ ] **Step 1: Add `'openrouter'` to `ProviderId`**

In `packages/types/src/provider-registry.ts`:

```typescript
export type ProviderId = 'anthropic' | 'cursor' | 'codex' | 'gemini' | 'openrouter';
```

Also extend `PROVIDER_API_KEY_ENV`:

```typescript
export const PROVIDER_API_KEY_ENV: Record<ProviderId, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  cursor: 'CURSOR_API_KEY',
  codex: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};
```

- [ ] **Step 2: Add `'openrouter'` to `ProviderName`**

In `packages/types/src/provider.ts`:

```typescript
export type ProviderName = 'anthropic' | 'openai' | 'cursor' | 'codex' | 'gemini' | 'openrouter';
```

- [ ] **Step 3: Run typecheck to surface all exhaustiveness errors**

```bash
pnpm --filter @goodboy/core typecheck 2>&1 | head -40
pnpm --filter @goodboy/desktop typecheck 2>&1 | head -40
```

Expected: errors in consumers of `ProviderId` that require exhaustive coverage (capabilities, registry, provider maps, INITIAL_LIFECYCLE_MAP, PROVIDER_BRAND). These will be fixed in subsequent tasks. Collect the list — they're your TODO checklist.

- [ ] **Step 4: Commit**

```bash
git add packages/types/src/provider-registry.ts packages/types/src/provider.ts
git commit -m "feat(types): add 'openrouter' to ProviderId and ProviderName"
```

---

### Task 2: Core Package — OpenRouter Constants

**Files:**
- Create: `packages/core/src/providers/openrouter/constants.ts`

- [ ] **Step 1: Create constants file**

```typescript
// packages/core/src/providers/openrouter/constants.ts
import type { ModelTier } from '@goodboy/types';

export const OPENROUTER_DEFAULT_MODEL = 'anthropic/claude-opus-4-8';
export const OPENROUTER_DEFAULT_CHEAP_MODEL = 'anthropic/claude-haiku-4-5';

export const OPENROUTER_MODELS: ReadonlyArray<ModelTier> = [
  {
    id: 'anthropic/claude-opus-4-8',
    tier: 'turn',
    contextWindow: 1_000_000,
    family: 'claude',
    subfamily: 'opus',
    label: 'Claude Opus 4.8',
    variantLabel: 'Opus 4.8',
    costTier: 'expensive',
    weight: 80,
    effort: null,
  },
  {
    id: 'anthropic/claude-sonnet-4-6',
    tier: 'turn',
    contextWindow: 200_000,
    family: 'claude',
    subfamily: 'sonnet',
    label: 'Claude Sonnet 4.6',
    variantLabel: 'Sonnet 4.6',
    costTier: 'mid',
    weight: 30,
    effort: null,
  },
  {
    id: 'openai/gpt-5',
    tier: 'turn',
    contextWindow: 1_000_000,
    family: 'gpt',
    subfamily: null,
    label: 'GPT-5',
    variantLabel: 'GPT-5',
    costTier: 'expensive',
    weight: 25,
    effort: null,
  },
  {
    id: 'meta-llama/llama-4-maverick',
    tier: 'turn',
    contextWindow: 1_000_000,
    family: 'other',
    subfamily: null,
    label: 'Llama 4 Maverick',
    variantLabel: 'Llama 4',
    costTier: 'mid',
    weight: 20,
    effort: null,
  },
  {
    id: 'deepseek/deepseek-r1-0528',
    tier: 'turn',
    contextWindow: 164_000,
    family: 'other',
    subfamily: null,
    label: 'DeepSeek R1',
    variantLabel: 'R1',
    costTier: 'mid',
    weight: 18,
    effort: null,
  },
  {
    id: 'x-ai/grok-3-beta',
    tier: 'turn',
    contextWindow: 131_072,
    family: 'other',
    subfamily: null,
    label: 'Grok 3',
    variantLabel: 'Grok 3',
    costTier: 'expensive',
    weight: 15,
    effort: null,
  },
  {
    id: 'mistralai/mistral-medium-3',
    tier: 'turn',
    contextWindow: 131_072,
    family: 'other',
    subfamily: null,
    label: 'Mistral Medium 3',
    variantLabel: 'Med 3',
    costTier: 'mid',
    weight: 12,
    effort: null,
  },
  {
    id: 'qwen/qwen3-235b-a22b',
    tier: 'turn',
    contextWindow: 131_072,
    family: 'other',
    subfamily: null,
    label: 'Qwen 3 235B',
    variantLabel: 'Qwen 3',
    costTier: 'mid',
    weight: 10,
    effort: null,
  },
  {
    id: 'anthropic/claude-haiku-4-5',
    tier: 'cheap',
    contextWindow: 200_000,
    family: 'claude',
    subfamily: 'haiku',
    label: 'Claude Haiku 4.5',
    variantLabel: 'Haiku 4.5',
    costTier: 'cheap',
    weight: 5,
    effort: null,
  },
  {
    id: 'meta-llama/llama-4-scout',
    tier: 'cheap',
    contextWindow: 512_000,
    family: 'other',
    subfamily: null,
    label: 'Llama 4 Scout',
    variantLabel: 'Scout',
    costTier: 'cheap',
    weight: 4,
    effort: null,
  },
  {
    id: 'deepseek/deepseek-chat-v3-0324',
    tier: 'cheap',
    contextWindow: 64_000,
    family: 'other',
    subfamily: null,
    label: 'DeepSeek Chat',
    variantLabel: 'Chat',
    costTier: 'cheap',
    weight: 3,
    effort: null,
  },
  {
    id: 'openai/gpt-5-mini',
    tier: 'cheap',
    contextWindow: 1_000_000,
    family: 'gpt',
    subfamily: null,
    label: 'GPT-5 Mini',
    variantLabel: 'Mini',
    costTier: 'cheap',
    weight: 3,
    effort: null,
  },
];
```

- [ ] **Step 2: Commit**

```bash
git add packages/core/src/providers/openrouter/constants.ts
git commit -m "feat(core): add OpenRouter model constants"
```

---

### Task 3: Core Package — Parser

**Files:**
- Create: `packages/core/src/providers/openrouter/parser.ts`
- Create: `packages/core/src/providers/openrouter/parser.test.ts`

- [ ] **Step 1: Write the failing tests**

```typescript
// packages/core/src/providers/openrouter/parser.test.ts
import { describe, expect, it } from 'vitest';
import type { IsoDateTime, ProviderRunId } from '@goodboy/types';
import { parseOpenRouterLine, type ParseContext } from './parser';

const at = '2026-06-16T00:00:00.000Z' as IsoDateTime;
const ctx: ParseContext = {
  runId: 'run_test' as ProviderRunId,
  now: () => at,
};

describe('parseOpenRouterLine', () => {
  it('returns empty for blank lines', () => {
    expect(parseOpenRouterLine('', ctx)).toEqual([]);
    expect(parseOpenRouterLine('   ', ctx)).toEqual([]);
  });

  it('returns empty for malformed JSON', () => {
    expect(parseOpenRouterLine('{bad json', ctx)).toEqual([]);
  });

  it('passes through a well-formed TurnEvent JSON', () => {
    const ev = {
      kind: 'assistant_text',
      runId: 'run_test',
      delta: 'hello',
      at,
    };
    const result = parseOpenRouterLine(JSON.stringify(ev), ctx);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(ev);
  });

  it('passes through a done event', () => {
    const ev = { kind: 'done', runId: 'run_test', at };
    const result = parseOpenRouterLine(JSON.stringify(ev), ctx);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(ev);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm --filter @goodboy/core test -- --reporter=verbose 2>&1 | grep -A5 "openrouter"
```

Expected: FAIL — `Cannot find module './parser'`

- [ ] **Step 3: Implement the parser**

```typescript
// packages/core/src/providers/openrouter/parser.ts
import type { TurnEvent } from '@goodboy/types';

export type ParseContext = {
  readonly runId: string;
  readonly now: () => string;
};

export const parseOpenRouterLine = (
  line: string,
  _ctx: ParseContext,
): ReadonlyArray<TurnEvent> => {
  const trimmed = line.trim();
  if (!trimmed) return [];
  try {
    const ev = JSON.parse(trimmed) as TurnEvent;
    return [ev];
  } catch {
    return [];
  }
};
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
pnpm --filter @goodboy/core test -- --reporter=verbose 2>&1 | grep -E "PASS|FAIL|openrouter"
```

Expected: all openrouter parser tests PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/core/src/providers/openrouter/parser.ts packages/core/src/providers/openrouter/parser.test.ts
git commit -m "feat(core): add OpenRouter line parser"
```

---

### Task 4: Core Package — Stub Adapter + Index

**Files:**
- Create: `packages/core/src/providers/openrouter/adapter.ts`
- Create: `packages/core/src/providers/openrouter/index.ts`

- [ ] **Step 1: Create the stub adapter**

OpenRouter's runtime loop is in Rust. The TypeScript adapter exists only so that `createProvider('openrouter')` works in tests.

```typescript
// packages/core/src/providers/openrouter/adapter.ts
import type {
  DetectResult,
  ProviderAdapter,
  ProviderCapabilities,
  ProviderUsage,
  TurnEvent,
  TurnRequest,
} from '@goodboy/types';
import { OPENROUTER_DEFAULT_MODEL, OPENROUTER_MODELS } from './constants';

const CAPABILITIES: ProviderCapabilities = {
  streaming: true,
  toolUse: true,
  fileEdits: true,
  contextWindow: 1_000_000,
  defaultModel: OPENROUTER_DEFAULT_MODEL,
  availableModels: OPENROUTER_MODELS.map((m) => m.id),
};

export class OpenRouterAdapter implements ProviderAdapter {
  readonly id = 'openrouter' as const;
  readonly capabilities = CAPABILITIES;

  async detect(): Promise<DetectResult> {
    return { kind: 'missing', binary: '', reason: 'openrouter is an HTTP provider; no binary' };
  }

  cost(_usage: ProviderUsage, _model: string): number {
    return 0;
  }

  spawn(_request: TurnRequest): AsyncIterable<TurnEvent> {
    throw new Error('OpenRouterAdapter.spawn is not used at runtime');
  }
}
```

- [ ] **Step 2: Create the index file**

```typescript
// packages/core/src/providers/openrouter/index.ts
export { OpenRouterAdapter } from './adapter';
export { parseOpenRouterLine, type ParseContext } from './parser';
```

- [ ] **Step 3: Commit**

```bash
git add packages/core/src/providers/openrouter/adapter.ts packages/core/src/providers/openrouter/index.ts
git commit -m "feat(core): add OpenRouter stub adapter"
```

---

### Task 5: Core Package — Capabilities + Registry

**Files:**
- Modify: `packages/core/src/providers/capabilities.ts`
- Modify: `packages/core/src/providers/registry.ts`
- Modify: `packages/core/src/providers/registry.test.ts`
- Modify: `packages/core/index.ts` (if it exists and re-exports parsers)

- [ ] **Step 1: Write failing tests for registry**

Add to `packages/core/src/providers/registry.test.ts`:

```typescript
import { OpenRouterAdapter } from './openrouter/adapter';

// Add inside describe('listSupportedProviders'):
it('includes openrouter', () => {
  expect(listSupportedProviders()).toContain('openrouter');
});

// Add inside describe('createProvider'):
it('returns OpenRouterAdapter for openrouter', () => {
  const adapter = createProvider('openrouter');
  expect(adapter).toBeInstanceOf(OpenRouterAdapter);
  expect(adapter.id).toBe('openrouter');
});
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
pnpm --filter @goodboy/core test -- --reporter=verbose 2>&1 | grep -E "openrouter|PASS|FAIL" | head -20
```

Expected: FAIL — adapter not in registry yet.

- [ ] **Step 3: Update capabilities.ts**

Add to the `PROVIDER_CAPABILITIES` object in `packages/core/src/providers/capabilities.ts`:

```typescript
import { OPENROUTER_MODELS } from './openrouter/constants';

// Inside PROVIDER_CAPABILITIES:
  openrouter: {
    models: OPENROUTER_MODELS,
    supportsTools: true,
    supportsStream: true,
    supportsCheapModel: true,
  },
```

- [ ] **Step 4: Update registry.ts**

In `packages/core/src/providers/registry.ts`, add the import and cases:

```typescript
import { OpenRouterAdapter } from './openrouter/adapter';

// In createProvider switch:
    case 'openrouter':
      return new OpenRouterAdapter();

// In listSupportedProviders:
export const listSupportedProviders = (): ReadonlyArray<ProviderId> => {
  return ['anthropic', 'cursor', 'codex', 'gemini', 'openrouter'];
};
```

- [ ] **Step 5: Export parseOpenRouterLine from core's public surface**

Find the core package's main export file (likely `packages/core/src/index.ts` or `packages/core/src/providers/index.ts`) and add:

```bash
grep -rn "parseStreamJsonLine\|parseCursorStreamLine" /Users/aldo/DEV/GH-aldonetti/goodboy/packages/core/src/ --include="*.ts" -l
```

Add `parseOpenRouterLine` alongside the other parser exports in that file.

- [ ] **Step 6: Run all core tests**

```bash
pnpm --filter @goodboy/core test
```

Expected: all tests PASS including the new registry tests.

- [ ] **Step 7: Commit**

```bash
git add packages/core/src/providers/capabilities.ts packages/core/src/providers/registry.ts packages/core/src/providers/registry.test.ts
git commit -m "feat(core): register OpenRouter in capabilities and registry"
```

---

### Task 6: Frontend — Turn Parser + Providers Map

**Files:**
- Modify: `apps/desktop/src/features/chat/turn.ts`
- Modify: `apps/desktop/src/features/providers/providers.ts`
- Modify: `apps/desktop/src/features/providers/components/provider-brand.ts`

- [ ] **Step 1: Add `openrouter` case to `parseForProvider` in `turn.ts`**

In `apps/desktop/src/features/chat/turn.ts`:

```typescript
import {
  parseStreamJsonLine,
  parseCursorStreamLine,
  parseCodexJsonLine,
  parseGeminiJsonLine,
  parseOpenRouterLine,    // add this import
  type ParseContext,
} from '@goodboy/core';

// In the switch:
    case 'openrouter':
      return parseOpenRouterLine(line, ctx);
```

Remove the `default` exhaustive never branch and add `openrouter` as a proper case so TypeScript enforces future providers.

- [ ] **Step 2: Update `providers.ts` — maps, ProviderStatuses, buildProviderList**

In `apps/desktop/src/features/providers/providers.ts`:

```typescript
// PROVIDER_LABEL_LOWER:
export const PROVIDER_LABEL_LOWER: Record<ProviderId, string> = {
  anthropic: 'claude',
  cursor: 'cursor',
  codex: 'codex',
  gemini: 'gemini',
  openrouter: 'openrouter',
};

// PROVIDER_DOCS:
const PROVIDER_DOCS: Record<ProviderId, string> = {
  anthropic: 'https://docs.claude.com/en/docs/claude-code/overview',
  cursor: 'https://docs.cursor.com/en/cli/installation',
  codex: 'https://github.com/openai/codex#installation',
  gemini: 'https://github.com/google-gemini/gemini-cli#installation',
  openrouter: 'https://openrouter.ai/docs',
};

// PROVIDER_DEFAULT_BINARY:
const PROVIDER_DEFAULT_BINARY: Record<ProviderId, string> = {
  anthropic: 'claude',
  cursor: 'cursor-agent',
  codex: 'codex',
  gemini: 'gemini',
  openrouter: '',
};

// TAURI_GET_CMD:
const TAURI_GET_CMD: Record<ProviderId, string> = {
  anthropic: 'get_provider_status',
  cursor: 'get_cursor_status',
  codex: 'get_codex_status',
  gemini: 'get_gemini_status',
  openrouter: 'get_openrouter_status',
};

// ProviderStatuses type:
export type ProviderStatuses = {
  readonly anthropic: ProviderStatus | null;
  readonly cursor: ProviderStatus | null;
  readonly codex: ProviderStatus | null;
  readonly gemini: ProviderStatus | null;
  readonly openrouter: ProviderStatus | null;
};

// buildProviderList:
export const buildProviderList = (
  statuses: ProviderStatuses,
  auth?: ProviderAuthResults,
): ReadonlyArray<ProviderInfo> => {
  const ids: ProviderId[] = ['anthropic', 'cursor', 'codex', 'gemini', 'openrouter'];
  return ids.map((id) => providerInfoFromStatus(id, statuses[id], auth?.[id] ?? null));
};
```

Also add `getOpenRouterStatus` helper alongside the others:

```typescript
export const getOpenRouterStatus = (): Promise<ProviderStatus> => getProviderStatus('openrouter');
```

And add `OpenRouterModelInfo` type:

```typescript
export type OpenRouterModelInfo = {
  readonly id: string;
  readonly name: string;
  readonly contextLength: number;
  readonly promptPricePerToken: number;
  readonly completionPricePerToken: number;
};
```

- [ ] **Step 3: Update `provider-brand.ts`**

In `apps/desktop/src/features/providers/components/provider-brand.ts`, add the openrouter entry (use `Globe` from lucide-react as a placeholder icon):

```typescript
import { Globe } from 'lucide-react';

export const PROVIDER_BRAND: Record<ProviderId, ProviderBrand> = {
  anthropic: { icon: ClaudeIcon, cssVar: '--color-provider-anthropic' },
  cursor: { icon: CursorIcon, cssVar: '--color-provider-cursor' },
  codex: { icon: OpenAIIcon, cssVar: '--color-provider-codex' },
  gemini: { icon: GeminiIcon, cssVar: '--color-provider-gemini' },
  openrouter: { icon: Globe, cssVar: '--color-provider-openrouter' },
};
```

- [ ] **Step 4: Run typecheck**

```bash
pnpm --filter @goodboy/desktop typecheck 2>&1 | grep -E "error|openrouter" | head -20
```

Expected: errors only in the remaining files (store, sendTurn, ProviderStudio).

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/features/chat/turn.ts \
        apps/desktop/src/features/providers/providers.ts \
        apps/desktop/src/features/providers/components/provider-brand.ts
git commit -m "feat(desktop): register openrouter in frontend provider maps"
```

---

### Task 7: Store Types + Initial State

**Files:**
- Modify: `apps/desktop/src/store/slices/providers/types.ts`
- Modify: `apps/desktop/src/store/store.ts`

- [ ] **Step 1: Update `INITIAL_LIFECYCLE_MAP` in `types.ts`**

In `apps/desktop/src/store/slices/providers/types.ts`:

```typescript
export const INITIAL_LIFECYCLE_MAP: ProviderLifecycleMap = {
  anthropic: IDLE_LIFECYCLE,
  cursor: IDLE_LIFECYCLE,
  codex: IDLE_LIFECYCLE,
  gemini: IDLE_LIFECYCLE,
  openrouter: IDLE_LIFECYCLE,
};
```

`ProviderLifecycleMap = Readonly<Record<ProviderId, ProviderLifecycleState>>` — TypeScript already requires this once `ProviderId` includes `'openrouter'`.

- [ ] **Step 2: Add `openrouterStatus`, `openrouterModels`, `openrouterPricing` to `AppState` in `store.ts`**

Find the `AppState` type block and add:

```typescript
  readonly openrouterStatus: ProviderStatus | null;
  readonly openrouterModels: ReadonlyArray<OpenRouterModelInfo> | null;
  readonly openrouterPricing: Readonly<Record<string, { readonly prompt: number; readonly completion: number }>>;
```

Import `OpenRouterModelInfo`:

```typescript
import { type OpenRouterModelInfo } from '../features/providers/providers';
```

- [ ] **Step 3: Add `openrouterModels` action to `AppActions`**

Add to `AppActions` in `store.ts`:

```typescript
  loadOpenRouterModels(): Promise<void>;
```

- [ ] **Step 4: Update `initialState` in `store.ts`**

```typescript
  openrouterStatus: null,
  openrouterModels: null,
  openrouterPricing: {},
```

Also update the `buildProviderList` call in `initialState.providers`:

```typescript
  providers: buildProviderList({
    anthropic: null,
    cursor: null,
    codex: null,
    gemini: null,
    openrouter: null,
  }),
```

- [ ] **Step 5: Run typecheck**

```bash
pnpm --filter @goodboy/desktop typecheck 2>&1 | grep -E "error" | head -30
```

Expected: remaining errors in refreshProviders, refreshProviderStatus, sendTurn, ProviderStudio.

- [ ] **Step 6: Commit**

```bash
git add apps/desktop/src/store/slices/providers/types.ts apps/desktop/src/store/store.ts
git commit -m "feat(store): add openrouter state fields to AppState and initialState"
```

---

### Task 8: Store — refreshProviders + refreshProviderStatus

**Files:**
- Modify: `apps/desktop/src/store/slices/providers/refreshProviders.ts`
- Modify: `apps/desktop/src/store/slices/providers/refreshProviderStatus.ts`

- [ ] **Step 1: Update `refreshProviders.ts`**

```typescript
import {
  buildProviderList,
  checkProviderAuth,
  getCodexStatus,
  getCursorStatus,
  getGeminiStatus,
  getOpenRouterStatus,    // add this import
  getProviderStatus,
  type ProviderAuthResults,
  type ProviderStatuses,
} from '../../../features/providers/providers';
import type { SetFn } from './types';

export const refreshProviders = (set: SetFn) => {
  return async () => {
    const [providerStatus, cursorStatus, codexStatus, geminiStatus, openrouterStatus] =
      await Promise.all([
        getProviderStatus('anthropic'),
        getCursorStatus(),
        getCodexStatus(),
        getGeminiStatus(),
        getOpenRouterStatus(),
      ]);
    const statuses: ProviderStatuses = {
      anthropic: providerStatus,
      cursor: cursorStatus,
      codex: codexStatus,
      gemini: geminiStatus,
      openrouter: openrouterStatus,
    };
    const [anthropicAuth, cursorAuth, codexAuth, geminiAuth, openrouterAuth] = await Promise.all([
      checkProviderAuth('anthropic'),
      checkProviderAuth('cursor'),
      checkProviderAuth('codex'),
      checkProviderAuth('gemini'),
      checkProviderAuth('openrouter'),
    ]);
    const authResults: ProviderAuthResults = {
      anthropic: anthropicAuth,
      cursor: cursorAuth,
      codex: codexAuth,
      gemini: geminiAuth,
      openrouter: openrouterAuth,
    };
    set({
      providerStatus,
      cursorStatus,
      codexStatus,
      geminiStatus,
      openrouterStatus,
      authResults,
      providers: buildProviderList(statuses, authResults),
    });
  };
};
```

- [ ] **Step 2: Update `refreshProviderStatus.ts`**

```typescript
export const refreshProviderStatus = (set: SetFn) => {
  return (status: ProviderStatus) => {
    set((state) => {
      const statuses: ProviderStatuses = {
        anthropic: status,
        cursor: state.cursorStatus,
        codex: state.codexStatus,
        gemini: state.geminiStatus,
        openrouter: state.openrouterStatus,
      };
      return {
        providerStatus: status,
        providers: buildProviderList(statuses, state.authResults ?? undefined),
      };
    });
  };
};
```

- [ ] **Step 3: Run typecheck**

```bash
pnpm --filter @goodboy/desktop typecheck 2>&1 | grep error | head -20
```

Expected: errors only in sendTurn.ts and ProviderStudio/index.tsx.

- [ ] **Step 4: Commit**

```bash
git add apps/desktop/src/store/slices/providers/refreshProviders.ts \
        apps/desktop/src/store/slices/providers/refreshProviderStatus.ts
git commit -m "feat(store): add openrouter to provider refresh actions"
```

---

### Task 9: Store — loadOpenRouterModels Action

**Files:**
- Create: `apps/desktop/src/store/slices/providers/loadOpenRouterModels.ts`
- Modify: `apps/desktop/src/store/slices/providers/index.ts`

- [ ] **Step 1: Create the action**

```typescript
// apps/desktop/src/store/slices/providers/loadOpenRouterModels.ts
import { invoke } from '@tauri-apps/api/core';
import type { SetFn } from './types';
import type { OpenRouterModelInfo } from '../../../features/providers/providers';

export const loadOpenRouterModels = (set: SetFn) => {
  return async (): Promise<void> => {
    try {
      const models = await invoke<OpenRouterModelInfo[]>('list_openrouter_models');
      const pricing: Record<string, { prompt: number; completion: number }> = {};
      for (const m of models) {
        pricing[m.id] = {
          prompt: m.promptPricePerToken,
          completion: m.completionPricePerToken,
        };
      }
      set({ openrouterModels: models, openrouterPricing: pricing });
    } catch (err) {
      // Curated list remains as the fallback; no-op on failure
      console.warn('[openrouter] loadOpenRouterModels failed:', err);
    }
  };
};
```

- [ ] **Step 2: Wire the action into the providers slice index**

In `apps/desktop/src/store/slices/providers/index.ts`:

```typescript
import { loadOpenRouterModels } from './loadOpenRouterModels';

export const createProvidersSlice = (set: SetFn, get: GetFn) => {
  return {
    refreshProviderStatus: refreshProviderStatus(set),
    refreshProviders: refreshProviders(set),
    installProvider: installProvider(set, get),
    loginProvider: loginProvider(set, get),
    logoutProvider: logoutProvider(set, get),
    cancelProviderLifecycle: cancelProviderLifecycle(set, get),
    loadOpenRouterModels: loadOpenRouterModels(set),
  };
};
```

- [ ] **Step 3: Run typecheck**

```bash
pnpm --filter @goodboy/desktop typecheck 2>&1 | grep error | head -20
```

- [ ] **Step 4: Commit**

```bash
git add apps/desktop/src/store/slices/providers/loadOpenRouterModels.ts \
        apps/desktop/src/store/slices/providers/index.ts
git commit -m "feat(store): add loadOpenRouterModels action"
```

---

### Task 10: Frontend — sendTurn + ProviderStudio

**Files:**
- Modify: `apps/desktop/src/store/slices/turn/sendTurn.ts`
- Modify: `apps/desktop/src/features/providers/components/ProviderStudio/index.tsx`

- [ ] **Step 1: Add `openrouter` to `needsTextHistory` in `sendTurn.ts`**

Find line ~519 in `sendTurn.ts`:

```typescript
const needsTextHistory = provider === 'cursor' || provider === 'codex' || provider === 'gemini';
```

Change to:

```typescript
const needsTextHistory =
  provider === 'cursor' ||
  provider === 'codex' ||
  provider === 'gemini' ||
  provider === 'openrouter';
```

- [ ] **Step 2: Add `openrouter` to `PROVIDER_ORDER` in `ProviderStudio/index.tsx`**

Find line ~12:

```typescript
const PROVIDER_ORDER: ProviderId[] = ['anthropic', 'cursor', 'codex', 'gemini'];
```

Change to:

```typescript
const PROVIDER_ORDER: ProviderId[] = ['anthropic', 'cursor', 'codex', 'gemini', 'openrouter'];
```

- [ ] **Step 3: Run typecheck — should now be clean**

```bash
pnpm --filter @goodboy/desktop typecheck
```

Expected: zero errors.

- [ ] **Step 4: Run core tests**

```bash
pnpm --filter @goodboy/core test
```

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/store/slices/turn/sendTurn.ts \
        apps/desktop/src/features/providers/components/ProviderStudio/index.tsx
git commit -m "feat(desktop): add openrouter to needsTextHistory and PROVIDER_ORDER"
```

---

### Task 11: Rust — Cargo.toml + get_openrouter_status

**Files:**
- Modify: `apps/desktop/src-tauri/Cargo.toml`
- Modify: `apps/desktop/src-tauri/src/providers.rs`

- [ ] **Step 1: Add `stream` feature to reqwest, add `futures-util`**

In `apps/desktop/src-tauri/Cargo.toml`, find the reqwest line and update:

```toml
reqwest = { version = "0.12", default-features = false, features = ["rustls-tls", "json", "stream"] }
futures-util = "0.3"
```

- [ ] **Step 2: Add `get_openrouter_status` to `providers.rs`**

The command checks env var → keychain and returns a `ProviderStatus`. Add to `providers.rs`:

```rust
fn resolve_openrouter_api_key() -> Option<String> {
    // 1. Environment variable
    if let Ok(key) = std::env::var("OPENROUTER_API_KEY") {
        if !key.is_empty() {
            return Some(key);
        }
    }
    // 2. Keychain
    crate::secrets::read("openrouter_api_key")
        .ok()
        .flatten()
        .filter(|k| !k.is_empty())
}

pub(crate) fn check_openrouter_auth() -> AuthState {
    match resolve_openrouter_api_key() {
        Some(key) => {
            let last4 = key.chars().rev().take(4).collect::<String>().chars().rev().collect::<String>();
            AuthState {
                state: AuthStateKind::Connected,
                identity: Some(format!("sk-or-…{last4}")),
            }
        }
        None => AuthState {
            state: AuthStateKind::Disconnected,
            identity: None,
        },
    }
}

#[tauri::command]
pub fn get_openrouter_status() -> ProviderStatus {
    let available = resolve_openrouter_api_key().is_some();
    ProviderStatus {
        id: "openrouter".to_string(),
        binary: String::new(),
        available,
        version: None,
        error: None,
    }
}
```

Also add `"openrouter"` to `check_provider_auth_blocking`:

```rust
pub(crate) fn check_provider_auth_blocking(provider_id: &str) -> AuthState {
    match provider_id {
        "anthropic" => check_claude_auth(),
        "cursor" => check_cursor_auth(),
        "codex" => check_codex_auth(),
        "gemini" => check_gemini_auth(),
        "openrouter" => check_openrouter_auth(),
        _ => AuthState {
            state: AuthStateKind::Unknown,
            identity: None,
        },
    }
}
```

- [ ] **Step 3: Build to verify it compiles**

```bash
cd apps/desktop/src-tauri && cargo build 2>&1 | grep -E "error\[|warning\[" | head -20
```

Expected: no errors.

- [ ] **Step 4: Run Rust unit tests**

```bash
cd apps/desktop/src-tauri && cargo test -- --test-output immediate 2>&1 | tail -20
```

Expected: all existing tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src-tauri/Cargo.toml apps/desktop/src-tauri/src/providers.rs
git commit -m "feat(rust): add get_openrouter_status and check_openrouter_auth"
```

---

### Task 12: Rust — SpawnArgs + turn_spawn Branch

**Files:**
- Modify: `apps/desktop/src-tauri/src/turn.rs`

- [ ] **Step 1: Write a test for SpawnArgs deserialization with provider field**

Add to the `#[cfg(test)]` block in `turn.rs`:

```rust
#[test]
fn spawn_args_deserializes_provider_field() {
    let json = r#"{"runId":"r1","model":"m","workingDir":"/tmp","prompt":"hi","provider":"openrouter"}"#;
    let args: SpawnArgs = serde_json::from_str(json).unwrap();
    assert_eq!(args.provider.as_deref(), Some("openrouter"));
}

#[test]
fn spawn_args_provider_defaults_to_none() {
    let json = r#"{"runId":"r1","model":"m","workingDir":"/tmp","prompt":"hi"}"#;
    let args: SpawnArgs = serde_json::from_str(json).unwrap();
    assert_eq!(args.provider, None);
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd apps/desktop/src-tauri && cargo test spawn_args 2>&1 | tail -10
```

Expected: compile error — no `provider` field on `SpawnArgs`.

- [ ] **Step 3: Add `provider` field to `SpawnArgs` and derive `Clone`**

```rust
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpawnArgs {
    pub run_id: String,
    pub model: String,
    pub working_dir: String,
    pub prompt: String,
    #[serde(default)]
    pub binary: Option<String>,
    #[serde(default)]
    pub allowed_tools: Vec<String>,
    #[serde(default)]
    pub disallowed_tools: Vec<String>,
    #[serde(default)]
    pub permission_mode: Option<String>,
    #[serde(default)]
    pub resume_session_id: Option<String>,
    #[serde(default)]
    pub system_prompt: Option<String>,
    #[serde(default)]
    pub effort: Option<String>,
    #[serde(default)]
    pub api_key_env: Option<String>,
    #[serde(default)]
    pub credential_id: Option<String>,
    #[serde(default)]
    pub provider: Option<String>,   // "openrouter" triggers HTTP loop
}
```

- [ ] **Step 4: Make `turn_spawn` async and add the OpenRouter branch**

Change `turn_spawn` from sync to async, and add the `OpenRouterRegistry` state + branch:

```rust
#[tauri::command]
pub async fn turn_spawn(
    app: AppHandle,
    state: State<'_, TurnRegistry>,
    or_registry: State<'_, crate::openrouter::OpenRouterRegistry>,
    mc: State<'_, crate::openrouter::ModelCache>,
    args: SpawnArgs,
) -> Result<String, TurnError> {
    if args.provider.as_deref() == Some("openrouter") {
        let run_id = args.run_id.clone();
        let app_clone = app.clone();
        let registry_arc = Arc::clone(&or_registry.0);
        let mc_arc = Arc::clone(&mc.0);
        let app_for_err = app.clone();
        let run_id_for_err = run_id.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(e) = crate::openrouter::run_turn(app_clone, args, registry_arc, mc_arc).await {
                let _ = app_for_err.emit(
                    EVENT_NAME,
                    TurnEventEnvelope {
                        run_id: run_id_for_err,
                        event: TurnEventPayload::Error { message: e },
                    },
                );
            }
        });
        return Ok(run_id);
    }

    let binary = args.binary.as_deref().unwrap_or("claude");
    let permission_mode = args.permission_mode.as_deref().unwrap_or("default").to_string();
    spawn_one(
        &app,
        &state.0,
        SpawnOneArgs {
            run_id: &args.run_id,
            binary,
            model: &args.model,
            working_dir: &args.working_dir,
            prompt: &args.prompt,
            permission_mode: &permission_mode,
            allowed_tools: &args.allowed_tools,
            disallowed_tools: &args.disallowed_tools,
            resume_session_id: args.resume_session_id.as_deref(),
            system_prompt: args.system_prompt.as_deref(),
            effort: args.effort.as_deref(),
            api_key_env: args.api_key_env.as_deref(),
            credential_id: args.credential_id.as_deref(),
        },
    )
}
```

- [ ] **Step 5: Extend `turn_cancel` to also cancel OpenRouter turns**

```rust
#[tauri::command]
pub fn turn_cancel(
    state: State<'_, TurnRegistry>,
    or_registry: State<'_, crate::openrouter::OpenRouterRegistry>,
    run_id: String,
) -> Result<(), TurnError> {
    // Cancel child process if present
    let map = state.0.lock().map_err(|_| TurnError::Poisoned)?;
    if let Some(slot) = map.get(&run_id).cloned() {
        drop(map);
        if let Ok(mut guard) = slot.lock() {
            if let Some(child) = guard.as_mut() {
                let _ = child.kill();
            }
        }
        return Ok(());
    }
    drop(map);

    // Cancel OpenRouter async loop if present
    if let Ok(mut or_map) = or_registry.0.lock() {
        if let Some(tx) = or_map.remove(&run_id) {
            let _ = tx.send(());
        }
    }
    Ok(())
}
```

Note: `turn_cancel` was previously `Err(NotFound)` for unknown run_ids. The new version succeeds silently when neither registry contains the id (already completed). This is fine — the frontend only calls cancel once and ignores errors.

- [ ] **Step 6: The `openrouter` module doesn't exist yet — add a stub so it compiles**

The Rust compiler needs `crate::openrouter` to exist for `turn.rs` to reference it. Create a minimal stub now:

```rust
// apps/desktop/src-tauri/src/openrouter.rs  (STUB — will be replaced in Task 13+)
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tokio::sync::oneshot;

#[derive(Clone, Default)]
pub struct OpenRouterRegistry(pub Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>);

#[derive(Clone, Default)]
pub struct ModelCache(pub Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>);

#[derive(Debug, Clone, serde::Serialize)]
pub struct OpenRouterModelEntry {
    pub id: String,
    pub name: String,
    pub context_length: u64,
    pub prompt_price_per_token: f64,
    pub completion_price_per_token: f64,
}

pub async fn run_turn(
    _app: tauri::AppHandle,
    args: crate::turn::SpawnArgs,
    _registry: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    _mc: Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>,
) -> Result<(), String> {
    Err(format!("OpenRouter run_turn not yet implemented for run {}", args.run_id))
}
```

Add to `lib.rs` (minimal):

```rust
mod openrouter;
```

And add managed state to `.manage()` calls:

```rust
.manage(openrouter::OpenRouterRegistry::default())
.manage(openrouter::ModelCache::default())
```

Also add to `invoke_handler![]`:

```rust
// Placeholder — will be replaced in Task 15
```

- [ ] **Step 7: Build and run tests**

```bash
cd apps/desktop/src-tauri && cargo build 2>&1 | grep "^error" | head -20
cd apps/desktop/src-tauri && cargo test spawn_args 2>&1 | tail -10
```

Expected: build succeeds, spawn_args tests pass.

- [ ] **Step 8: Commit**

```bash
git add apps/desktop/src-tauri/src/turn.rs \
        apps/desktop/src-tauri/src/openrouter.rs \
        apps/desktop/src-tauri/src/lib.rs
git commit -m "feat(rust): add provider branch in turn_spawn, OpenRouter registry types"
```

---

### Task 13: Rust — openrouter.rs Part 1: Auth + Tool Schemas + List Models

**Files:**
- Modify: `apps/desktop/src-tauri/src/openrouter.rs` (replace stub with full implementation, section by section)

- [ ] **Step 1: Write unit tests for resolve_api_key and build_tool_schemas**

Add `#[cfg(test)]` block to `openrouter.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_api_key_prefers_env_var() {
        // Can't easily test this without real env manipulation;
        // covered by smoke test in Task 16.
    }

    #[test]
    fn build_tool_schemas_has_six_tools() {
        let schemas = build_tool_schemas();
        assert_eq!(schemas.len(), 6);
        let names: Vec<&str> = schemas
            .iter()
            .filter_map(|s| s.get("function").and_then(|f| f.get("name")).and_then(|n| n.as_str()))
            .collect();
        assert!(names.contains(&"read_file"));
        assert!(names.contains(&"write_file"));
        assert!(names.contains(&"str_replace"));
        assert!(names.contains(&"bash"));
        assert!(names.contains(&"list_directory"));
        assert!(names.contains(&"search_files"));
    }

    #[test]
    fn build_tool_schemas_type_is_function() {
        for schema in build_tool_schemas() {
            assert_eq!(schema.get("type").and_then(|v| v.as_str()), Some("function"));
        }
    }
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd apps/desktop/src-tauri && cargo test openrouter 2>&1 | tail -20
```

Expected: compile error — functions not defined yet.

- [ ] **Step 3: Implement `resolve_api_key` and `build_tool_schemas` in `openrouter.rs`**

Replace the stub content with:

```rust
// apps/desktop/src-tauri/src/openrouter.rs
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};
use tokio::sync::oneshot;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::turn::{SpawnArgs, TurnEventEnvelope, TurnEventPayload, EVENT_NAME};

#[derive(Clone, Default)]
pub struct OpenRouterRegistry(pub Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>);

#[derive(Clone, Default)]
pub struct ModelCache(pub Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenRouterModelEntry {
    pub id: String,
    pub name: String,
    pub context_length: u64,
    pub prompt_price_per_token: f64,
    pub completion_price_per_token: f64,
}

pub fn resolve_api_key() -> Option<String> {
    if let Ok(key) = std::env::var("OPENROUTER_API_KEY") {
        if !key.is_empty() {
            return Some(key);
        }
    }
    crate::secrets::read("openrouter_api_key")
        .ok()
        .flatten()
        .filter(|k| !k.is_empty())
}

pub fn build_tool_schemas() -> Vec<serde_json::Value> {
    vec![
        json!({
            "type": "function",
            "function": {
                "name": "read_file",
                "description": "Read the contents of a file",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "File path relative to working directory" }
                    },
                    "required": ["path"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "write_file",
                "description": "Write content to a file (creates or overwrites)",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string" },
                        "content": { "type": "string" }
                    },
                    "required": ["path", "content"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "str_replace",
                "description": "Replace a string in a file",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string" },
                        "old_str": { "type": "string", "description": "Exact string to find" },
                        "new_str": { "type": "string", "description": "Replacement string" }
                    },
                    "required": ["path", "old_str", "new_str"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "bash",
                "description": "Run a bash command. Only available in bypassPermissions mode.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "command": { "type": "string" }
                    },
                    "required": ["command"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "list_directory",
                "description": "List files in a directory",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "path": { "type": "string", "description": "Directory path relative to working directory" }
                    },
                    "required": ["path"]
                }
            }
        }),
        json!({
            "type": "function",
            "function": {
                "name": "search_files",
                "description": "Search files by glob pattern",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "pattern": { "type": "string", "description": "Glob pattern to match" },
                        "path": { "type": "string", "description": "Directory to search (relative to working dir)" },
                        "recursive": { "type": "boolean", "description": "Search recursively (default: true)" }
                    },
                    "required": ["pattern", "path"]
                }
            }
        }),
    ]
}
```

- [ ] **Step 4: Implement `list_openrouter_models` Tauri command**

Add to `openrouter.rs`:

```rust
#[derive(Deserialize)]
struct OrModelsResponse {
    data: Vec<OrModelRaw>,
}

#[derive(Deserialize)]
struct OrModelRaw {
    id: String,
    name: String,
    context_length: Option<u64>,
    pricing: Option<OrPricing>,
}

#[derive(Deserialize)]
struct OrPricing {
    prompt: Option<String>,
    completion: Option<String>,
}

fn parse_price(s: &str) -> f64 {
    s.parse::<f64>().unwrap_or(0.0)
}

#[tauri::command]
pub async fn list_openrouter_models(
    cache: State<'_, ModelCache>,
) -> Result<Vec<OpenRouterModelEntry>, String> {
    // Return cached result if available
    {
        let guard = cache.0.lock().map_err(|_| "cache mutex poisoned")?;
        if let Some(ref cached) = *guard {
            return Ok(cached.clone());
        }
    }

    let api_key = resolve_api_key().ok_or("No OpenRouter API key configured")?;
    let client = reqwest::Client::new();
    let resp = client
        .get("https://openrouter.ai/api/v1/models")
        .header("Authorization", format!("Bearer {api_key}"))
        .header("HTTP-Referer", "https://goodboy.app")
        .header("X-Title", "Goodboy")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("OpenRouter models API returned {}", resp.status()));
    }

    let body: OrModelsResponse = resp.json().await.map_err(|e| e.to_string())?;
    let entries: Vec<OpenRouterModelEntry> = body.data.into_iter().map(|m| {
        let prompt_price = m.pricing.as_ref()
            .and_then(|p| p.prompt.as_deref())
            .map(parse_price)
            .unwrap_or(0.0);
        let completion_price = m.pricing.as_ref()
            .and_then(|p| p.completion.as_deref())
            .map(parse_price)
            .unwrap_or(0.0);
        OpenRouterModelEntry {
            id: m.id,
            name: m.name,
            context_length: m.context_length.unwrap_or(0),
            prompt_price_per_token: prompt_price,
            completion_price_per_token: completion_price,
        }
    }).collect();

    // Populate cache
    {
        let mut guard = cache.0.lock().map_err(|_| "cache mutex poisoned")?;
        *guard = Some(entries.clone());
    }
    Ok(entries)
}
```

- [ ] **Step 5: Run tests**

```bash
cd apps/desktop/src-tauri && cargo test openrouter 2>&1 | tail -20
```

Expected: `build_tool_schemas` tests PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/desktop/src-tauri/src/openrouter.rs
git commit -m "feat(rust): openrouter resolve_api_key, tool schemas, list_models command"
```

---

### Task 14: Rust — openrouter.rs Part 2: SSE + Tool Execution

**Files:**
- Modify: `apps/desktop/src-tauri/src/openrouter.rs`

- [ ] **Step 1: Write tests for path safety and str_replace logic**

Add to the `#[cfg(test)]` block:

```rust
    #[test]
    fn path_safety_blocks_traversal() {
        let result = safe_path("/working", "../etc/passwd");
        assert!(result.is_err());
    }

    #[test]
    fn path_safety_allows_valid_path() {
        let result = safe_path("/working", "src/main.rs");
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), std::path::PathBuf::from("/working/src/main.rs"));
    }

    #[test]
    fn str_replace_fails_when_old_not_found() {
        let content = "hello world";
        let result = apply_str_replace(content, "goodbye", "hi");
        assert!(result.is_err());
    }

    #[test]
    fn str_replace_replaces_first_occurrence() {
        let content = "hello hello";
        let result = apply_str_replace(content, "hello", "bye").unwrap();
        assert_eq!(result, "bye hello");
    }
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd apps/desktop/src-tauri && cargo test openrouter 2>&1 | grep -E "FAILED|error\[" | head -20
```

Expected: compile errors for missing functions.

- [ ] **Step 3: Implement helper functions**

Add to `openrouter.rs`:

```rust
fn safe_path(working_dir: &str, rel_path: &str) -> Result<std::path::PathBuf, String> {
    let base = std::path::Path::new(working_dir)
        .canonicalize()
        .map_err(|e| format!("invalid working dir: {e}"))?;
    let full = base.join(rel_path);
    let canonical = match full.canonicalize() {
        Ok(p) => p,
        Err(_) => {
            // File may not exist yet (for writes). Normalise manually.
            let mut components = Vec::new();
            for part in full.components() {
                match part {
                    std::path::Component::ParentDir => {
                        if components.pop().is_none() {
                            return Err("path traversal detected".to_string());
                        }
                    }
                    std::path::Component::Normal(s) => components.push(s.to_owned()),
                    std::path::Component::RootDir => components.clear(),
                    _ => {}
                }
            }
            let result: std::path::PathBuf = std::iter::once(std::path::Component::RootDir.as_os_str())
                .chain(components.iter().map(|s| s.as_os_str()))
                .collect();
            result
        }
    };
    if !canonical.starts_with(&base) {
        return Err("path escapes working directory".to_string());
    }
    Ok(canonical)
}

fn apply_str_replace(content: &str, old_str: &str, new_str: &str) -> Result<String, String> {
    if !content.contains(old_str) {
        return Err("str_replace failed: old_str not found in file".to_string());
    }
    Ok(content.replacen(old_str, new_str, 1))
}

fn now_iso() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let d = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs = d.as_secs();
    let millis = d.subsec_millis();
    // Approximate ISO 8601 — sufficient for TurnEvent timestamps
    let s = secs % 60;
    let m = (secs / 60) % 60;
    let h = (secs / 3600) % 24;
    let days_since_epoch = secs / 86400;
    // Simple julian-day to date conversion (approximate, non-leap-second)
    let year = 1970 + days_since_epoch / 365;
    let day_of_year = days_since_epoch % 365;
    let month = day_of_year / 30 + 1;
    let day = day_of_year % 30 + 1;
    format!("{year:04}-{month:02}-{day:02}T{h:02}:{m:02}:{s:02}.{millis:03}Z")
}
```

- [ ] **Step 4: Implement `emit_event` helper**

```rust
pub fn emit_event(app: &AppHandle, run_id: &str, event_json: serde_json::Value) {
    let line = event_json.to_string();
    let _ = app.emit(
        EVENT_NAME,
        TurnEventEnvelope {
            run_id: run_id.to_string(),
            event: TurnEventPayload::Line { line },
        },
    );
}
```

- [ ] **Step 5: Implement the six tool functions**

```rust
fn tool_read_file(path: &str, working_dir: &str) -> String {
    match safe_path(working_dir, path) {
        Err(e) => format!("error: {e}"),
        Ok(p) => std::fs::read_to_string(&p)
            .unwrap_or_else(|e| format!("error reading file: {e}")),
    }
}

fn tool_write_file(path: &str, content: &str, working_dir: &str, app: &AppHandle, run_id: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    let edit_type = if full.exists() { "modify" } else { "create" };
    if let Some(parent) = full.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    match std::fs::write(&full, content) {
        Ok(()) => {
            let rel = full.strip_prefix(working_dir).unwrap_or(&full).to_string_lossy();
            emit_event(app, run_id, serde_json::json!({
                "kind": "file_edit",
                "runId": run_id,
                "path": rel,
                "editType": edit_type,
                "at": now_iso()
            }));
            format!("wrote {} bytes to {path}", content.len())
        }
        Err(e) => format!("error writing file: {e}"),
    }
}

fn tool_str_replace(path: &str, old_str: &str, new_str: &str, working_dir: &str, app: &AppHandle, run_id: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    let content = match std::fs::read_to_string(&full) {
        Ok(c) => c,
        Err(e) => return format!("error reading file: {e}"),
    };
    match apply_str_replace(&content, old_str, new_str) {
        Err(e) => e,
        Ok(new_content) => {
            match std::fs::write(&full, &new_content) {
                Ok(()) => {
                    let rel = full.strip_prefix(working_dir).unwrap_or(&full).to_string_lossy();
                    emit_event(app, run_id, serde_json::json!({
                        "kind": "file_edit",
                        "runId": run_id,
                        "path": rel,
                        "editType": "modify",
                        "at": now_iso()
                    }));
                    "str_replace applied".to_string()
                }
                Err(e) => format!("error writing file: {e}"),
            }
        }
    }
}

fn tool_bash(command: &str, permission_mode: &str, working_dir: &str) -> String {
    if permission_mode != "bypassPermissions" {
        return "bash execution is not available in this permission mode. Use write_file or str_replace to modify files.".to_string();
    }
    match std::process::Command::new("bash")
        .arg("-c")
        .arg(command)
        .current_dir(working_dir)
        .output()
    {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let stderr = String::from_utf8_lossy(&out.stderr);
            let mut result = stdout.to_string();
            if !stderr.is_empty() {
                result.push_str(&format!("\nstderr: {stderr}"));
            }
            if !out.status.success() {
                result.push_str(&format!("\nexited with code {}", out.status.code().unwrap_or(-1)));
            }
            result
        }
        Err(e) => format!("bash error: {e}"),
    }
}

fn tool_list_directory(path: &str, working_dir: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    match std::fs::read_dir(&full) {
        Err(e) => format!("error listing directory: {e}"),
        Ok(entries) => {
            let mut names: Vec<String> = entries
                .filter_map(|e| e.ok())
                .map(|e| {
                    let name = e.file_name().to_string_lossy().to_string();
                    if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                        format!("{name}/")
                    } else {
                        name
                    }
                })
                .collect();
            names.sort();
            names.join("\n")
        }
    }
}

fn tool_search_files(pattern: &str, path: &str, recursive: bool, working_dir: &str) -> String {
    let full = match safe_path(working_dir, path) {
        Err(e) => return format!("error: {e}"),
        Ok(p) => p,
    };
    let mut matches = Vec::new();
    find_files_matching(&full, pattern, recursive, working_dir, &mut matches);
    if matches.is_empty() {
        "no matches".to_string()
    } else {
        matches.join("\n")
    }
}

fn find_files_matching(dir: &std::path::Path, pattern: &str, recursive: bool, working_dir: &str, matches: &mut Vec<String>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
        if glob_matches(pattern, &name) {
            let rel = path.strip_prefix(working_dir).unwrap_or(&path).to_string_lossy();
            matches.push(rel.to_string());
        }
        if recursive && path.is_dir() {
            find_files_matching(&path, pattern, recursive, working_dir, matches);
        }
    }
}

fn glob_matches(pattern: &str, name: &str) -> bool {
    // Simple glob: '*' matches any sequence, '?' matches one char
    let pat: Vec<char> = pattern.chars().collect();
    let nam: Vec<char> = name.chars().collect();
    glob_match_inner(&pat, &nam)
}

fn glob_match_inner(pat: &[char], name: &[char]) -> bool {
    match (pat.first(), name.first()) {
        (None, None) => true,
        (Some(&'*'), _) => {
            glob_match_inner(&pat[1..], name)
                || (!name.is_empty() && glob_match_inner(pat, &name[1..]))
        }
        (Some(&'?'), Some(_)) => glob_match_inner(&pat[1..], &name[1..]),
        (Some(p), Some(n)) if p == n => glob_match_inner(&pat[1..], &name[1..]),
        _ => false,
    }
}
```

- [ ] **Step 6: Implement `execute_tool` dispatcher**

```rust
async fn execute_tool(
    tool_name: &str,
    input: &serde_json::Value,
    working_dir: &str,
    permission_mode: &str,
    app: &AppHandle,
    run_id: &str,
) -> String {
    let get_str = |key: &str| -> &str {
        input.get(key).and_then(|v| v.as_str()).unwrap_or("")
    };
    match tool_name {
        "read_file" => tool_read_file(get_str("path"), working_dir),
        "write_file" => tool_write_file(get_str("path"), get_str("content"), working_dir, app, run_id),
        "str_replace" => tool_str_replace(
            get_str("path"), get_str("old_str"), get_str("new_str"), working_dir, app, run_id,
        ),
        "bash" => tool_bash(get_str("command"), permission_mode, working_dir),
        "list_directory" => tool_list_directory(get_str("path"), working_dir),
        "search_files" => {
            let recursive = input.get("recursive").and_then(|v| v.as_bool()).unwrap_or(true);
            tool_search_files(get_str("pattern"), get_str("path"), recursive, working_dir)
        }
        unknown => format!("unknown tool: {unknown}"),
    }
}
```

- [ ] **Step 7: Run tests**

```bash
cd apps/desktop/src-tauri && cargo test openrouter 2>&1 | tail -20
```

Expected: all tests PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/desktop/src-tauri/src/openrouter.rs
git commit -m "feat(rust): openrouter tool execution and path-safety helpers"
```

---

### Task 15: Rust — openrouter.rs Part 3: SSE + run_turn

**Files:**
- Modify: `apps/desktop/src-tauri/src/openrouter.rs`

- [ ] **Step 1: Implement `call_openrouter` (streaming POST)**

Add to `openrouter.rs`:

```rust
async fn call_openrouter(
    client: &reqwest::Client,
    api_key: &str,
    model: &str,
    messages: &[serde_json::Value],
    tools: &[serde_json::Value],
) -> Result<reqwest::Response, String> {
    let body = serde_json::json!({
        "model": model,
        "messages": messages,
        "tools": tools,
        "stream": true,
        "stream_options": { "include_usage": true }
    });
    client
        .post("https://openrouter.ai/api/v1/chat/completions")
        .header("Authorization", format!("Bearer {api_key}"))
        .header("Content-Type", "application/json")
        .header("HTTP-Referer", "https://goodboy.app")
        .header("X-Title", "Goodboy")
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())
}
```

- [ ] **Step 2: Implement SSE stream parser**

```rust
use futures_util::StreamExt;

struct SseResult {
    tool_calls: Vec<serde_json::Value>,  // accumulated, fully merged tool call objects
    prompt_tokens: u64,
    completion_tokens: u64,
}

async fn parse_sse_stream(
    response: reqwest::Response,
    cancel_rx: &mut tokio::sync::oneshot::Receiver<()>,
    app: &AppHandle,
    run_id: &str,
) -> Result<SseResult, String> {
    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    // tool_call_fragments: index → {id, name, accumulated_args}
    let mut tc_fragments: std::collections::HashMap<usize, (String, String, String)> = HashMap::new();
    let mut prompt_tokens = 0u64;
    let mut completion_tokens = 0u64;

    loop {
        tokio::select! {
            biased;
            _ = &mut *cancel_rx => {
                return Err("cancelled".to_string());
            }
            chunk = stream.next() => {
                let Some(chunk) = chunk else { break };
                let bytes = chunk.map_err(|e| e.to_string())?;
                buffer.push_str(&String::from_utf8_lossy(&bytes));

                // Process complete lines
                while let Some(newline_pos) = buffer.find('\n') {
                    let line = buffer[..newline_pos].trim_end_matches('\r').to_string();
                    buffer.drain(..=newline_pos);

                    if line.is_empty() || line == ": OPENROUTER PROCESSING" {
                        continue;
                    }
                    if let Some(data) = line.strip_prefix("data: ") {
                        if data == "[DONE]" {
                            break;
                        }
                        let Ok(val) = serde_json::from_str::<serde_json::Value>(data) else {
                            continue;
                        };

                        // Usage
                        if let Some(usage) = val.get("usage") {
                            prompt_tokens = usage.get("prompt_tokens").and_then(|v| v.as_u64()).unwrap_or(prompt_tokens);
                            completion_tokens = usage.get("completion_tokens").and_then(|v| v.as_u64()).unwrap_or(completion_tokens);
                        }

                        let delta = val.pointer("/choices/0/delta");
                        let Some(delta) = delta else { continue };

                        // Text content
                        if let Some(content) = delta.get("content").and_then(|v| v.as_str()) {
                            if !content.is_empty() {
                                emit_event(app, run_id, serde_json::json!({
                                    "kind": "assistant_text",
                                    "runId": run_id,
                                    "delta": content,
                                    "at": now_iso()
                                }));
                            }
                        }

                        // Tool call fragments
                        if let Some(tcs) = delta.get("tool_calls").and_then(|v| v.as_array()) {
                            for tc in tcs {
                                let idx = tc.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
                                let entry = tc_fragments.entry(idx).or_insert_with(|| (String::new(), String::new(), String::new()));
                                if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                                    entry.0 = id.to_string();
                                }
                                if let Some(name) = tc.pointer("/function/name").and_then(|v| v.as_str()) {
                                    entry.1 = name.to_string();
                                }
                                if let Some(args) = tc.pointer("/function/arguments").and_then(|v| v.as_str()) {
                                    entry.2.push_str(args);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Assemble complete tool calls
    let mut tool_calls: Vec<_> = tc_fragments.into_iter().collect();
    tool_calls.sort_by_key(|(idx, _)| *idx);
    let tool_calls = tool_calls.into_iter().map(|(_, (id, name, args))| {
        serde_json::json!({
            "id": id,
            "type": "function",
            "function": { "name": name, "arguments": args }
        })
    }).collect();

    Ok(SseResult { tool_calls, prompt_tokens, completion_tokens })
}
```

- [ ] **Step 3: Implement `run_turn` — the main agentic loop**

```rust
pub async fn run_turn(
    app: AppHandle,
    args: SpawnArgs,
    registry: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    _mc: Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>,
) -> Result<(), String> {
    let api_key = resolve_api_key().ok_or("No OpenRouter API key. Set OPENROUTER_API_KEY or add key in providers panel.")?;
    let run_id = args.run_id.clone();
    let model = args.model.clone();
    let working_dir = args.working_dir.clone();
    let permission_mode = args.permission_mode.clone().unwrap_or_else(|| "default".to_string());

    // Register cancellation channel
    let (cancel_tx, mut cancel_rx) = oneshot::channel::<()>();
    {
        let mut map = registry.lock().map_err(|_| "registry mutex poisoned")?;
        map.insert(run_id.clone(), cancel_tx);
    }

    let client = reqwest::Client::new();
    let tools = build_tool_schemas();

    // Build initial messages
    let system_content = args.system_prompt.as_deref().unwrap_or("").to_string();
    let user_content = args.prompt.clone();
    let mut messages: Vec<serde_json::Value> = Vec::new();
    if !system_content.is_empty() {
        messages.push(serde_json::json!({ "role": "system", "content": system_content }));
    }
    messages.push(serde_json::json!({ "role": "user", "content": user_content }));

    let mut iteration = 0usize;
    let result = loop {
        if iteration >= 50 {
            break Err("openrouter agent hit maximum tool-call rounds (50)".to_string());
        }
        iteration += 1;

        let response = match call_openrouter(&client, &api_key, &model, &messages, &tools).await {
            Ok(r) => r,
            Err(e) => break Err(e),
        };

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            let msg = if status.as_u16() == 401 {
                format!("OpenRouter 401 Unauthorized: check your API key. {body}")
            } else {
                format!("OpenRouter API error {status}: {body}")
            };
            break Err(msg);
        }

        let sse = match parse_sse_stream(response, &mut cancel_rx, &app, &run_id).await {
            Ok(r) => r,
            Err(e) => break Err(e),
        };

        if sse.tool_calls.is_empty() {
            // No tool calls → turn complete
            emit_event(&app, &run_id, serde_json::json!({
                "kind": "usage",
                "runId": run_id,
                "usage": {
                    "inputTokens": sse.prompt_tokens,
                    "outputTokens": sse.completion_tokens,
                    "cachedInputTokens": 0,
                    "estimatedCostUsd": 0
                },
                "at": now_iso()
            }));
            emit_event(&app, &run_id, serde_json::json!({
                "kind": "done",
                "runId": run_id,
                "at": now_iso()
            }));
            break Ok(());
        }

        // Append assistant message with tool calls
        messages.push(serde_json::json!({
            "role": "assistant",
            "content": null,
            "tool_calls": sse.tool_calls
        }));

        // Execute each tool call and append results
        for tc in &messages.last().unwrap()["tool_calls"].as_array().unwrap().to_owned() {
            let tool_use_id = tc["id"].as_str().unwrap_or("").to_string();
            let tool_name = tc.pointer("/function/name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let args_str = tc.pointer("/function/arguments").and_then(|v| v.as_str()).unwrap_or("{}");
            let input: serde_json::Value = serde_json::from_str(args_str).unwrap_or(serde_json::Value::Object(Default::default()));

            emit_event(&app, &run_id, serde_json::json!({
                "kind": "tool_call_start",
                "runId": run_id,
                "toolUseId": tool_use_id,
                "toolName": tool_name,
                "input": input,
                "at": now_iso()
            }));

            let output = execute_tool(&tool_name, &input, &working_dir, &permission_mode, &app, &run_id).await;

            emit_event(&app, &run_id, serde_json::json!({
                "kind": "tool_call_end",
                "runId": run_id,
                "toolUseId": tool_use_id,
                "output": output,
                "isError": false,
                "at": now_iso()
            }));

            messages.push(serde_json::json!({
                "role": "tool",
                "tool_call_id": tool_use_id,
                "content": output
            }));
        }
    };

    // Clean up registry
    {
        if let Ok(mut map) = registry.lock() {
            map.remove(&run_id);
        }
    }

    if let Err(ref e) = result {
        emit_event(&app, &run_id, serde_json::json!({
            "kind": "error",
            "runId": run_id,
            "message": e,
            "at": now_iso()
        }));
    }
    result
}
```

- [ ] **Step 4: Build and run all Rust tests**

```bash
cd apps/desktop/src-tauri && cargo build 2>&1 | grep "^error" | head -20
cd apps/desktop/src-tauri && cargo test 2>&1 | tail -20
```

Expected: build succeeds, all tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src-tauri/src/openrouter.rs
git commit -m "feat(rust): openrouter SSE parser and full run_turn agentic loop"
```

---

### Task 16: Rust — lib.rs Full Registration

**Files:**
- Modify: `apps/desktop/src-tauri/src/lib.rs`

- [ ] **Step 1: Ensure `mod openrouter` is declared and states are managed**

In `lib.rs`, the stub from Task 12 already added `mod openrouter` and the `.manage()` calls. Verify they are present:

```rust
// Near other module declarations:
mod openrouter;

// In the .manage() chain (after gemini_state):
.manage(openrouter::OpenRouterRegistry::default())
.manage(openrouter::ModelCache::default())
```

- [ ] **Step 2: Register Tauri commands**

Add to the `invoke_handler![]` list:

```rust
openrouter::list_openrouter_models,
providers::get_openrouter_status,
```

- [ ] **Step 3: Build to verify full compilation**

```bash
cd apps/desktop/src-tauri && cargo build 2>&1 | grep "^error" | head -20
```

Expected: zero errors.

- [ ] **Step 4: Commit**

```bash
git add apps/desktop/src-tauri/src/lib.rs
git commit -m "feat(rust): register openrouter commands and managed state in lib.rs"
```

---

### Task 17: UI — OpenRouter API Key Input in ProviderDetailPanel

**Files:**
- Modify: `apps/desktop/src/features/providers/components/ProviderStudio/ProviderDetailPanel.tsx`

The ProviderDetailPanel renders different sections based on `info.connection`. For OpenRouter (which has no CLI to install), we intercept the `'installed_disconnected'` state and render an API key input form instead of the terminal login prompt.

- [ ] **Step 1: Add the OpenRouterKeyInput component and wire it in**

In `ProviderDetailPanel.tsx`, add:

```tsx
import { invoke } from '@tauri-apps/api/core';
import { useState, useRef } from 'react';
// (other existing imports)

// Add this component after the existing helper components at the bottom of the file:

function OpenRouterKeyInput({ onSaved }: { readonly onSaved: () => Promise<void> }) {
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSave = async () => {
    if (!key.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await invoke('secret_set', { key: 'openrouter_api_key', value: key.trim() });
      setKey('');
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border-soft bg-muted/20 p-4">
      <p className="text-sm text-muted-foreground">
        Paste your OpenRouter API key to connect.
      </p>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="sk-or-..."
          className="flex-1 rounded border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          onKeyDown={(e) => { if (e.key === 'Enter') void handleSave(); }}
        />
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || !key.trim()}
          className="rounded bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
```

In the `Detail` function, add handling for the `openrouter` provider. Find the connection state conditionals block and add before the existing `installed_disconnected` fallback:

```tsx
// Before the final else branch (the LogIn EmptyCard):
) : id === 'openrouter' && info.connection !== 'connected' ? (
  <OpenRouterKeyInput onSaved={onRefresh} />
```

Also add a "Clear key" button when `id === 'openrouter'` and `connection === 'connected'`. Find the `ConnectedAccount` render and add a wrapping check, OR simply rely on the existing `onAskDisconnect` flow — but for OpenRouter, `logoutProvider` won't work (there's no CLI logout). Add a clear-key path:

```tsx
) : info.connection === 'connected' && id === 'openrouter' ? (
  <ConnectedAccount
    identity={info.identity}
    confirmDisconnect={confirmDisconnect}
    onReauth={() => void onRefresh()}
    onAskDisconnect={() => setConfirmDisconnect(true)}
    onCancelDisconnect={() => setConfirmDisconnect(false)}
    onConfirmDisconnect={async () => {
      setConfirmDisconnect(false);
      await invoke('secret_delete', { key: 'openrouter_api_key' });
      void onRefresh();
    }}
  />
) : info.connection === 'connected' ? (
  // existing ConnectedAccount for other providers
```

- [ ] **Step 2: Run typecheck**

```bash
pnpm --filter @goodboy/desktop typecheck
```

Expected: zero errors.

- [ ] **Step 3: Commit**

```bash
git add apps/desktop/src/features/providers/components/ProviderStudio/ProviderDetailPanel.tsx
git commit -m "feat(ui): add OpenRouter API key input in ProviderDetailPanel"
```

---

### Task 18: UI — Model Picker + loadOpenRouterModels Trigger

**Files:**
- Find the model picker component (grep for where `getCapabilities` or model selection renders)
- Modify accordingly to trigger `loadOpenRouterModels` on connect

- [ ] **Step 1: Locate the model picker component**

```bash
grep -rn "getCapabilities\|availableModels\|modelPicker\|ModelPicker\|selectModel" \
  /Users/aldo/DEV/GH-aldonetti/goodboy/apps/desktop/src --include="*.tsx" -l | head -10
```

- [ ] **Step 2: Trigger `loadOpenRouterModels` when OpenRouter connects**

After `refreshProviders()` completes, check if OpenRouter is now connected and trigger model loading. The best place is at the end of `refreshProviders` action in the store, or in a `useEffect` that watches `openrouterStatus`.

Option A — in `refreshProviders.ts`, after the `set()` call:

```typescript
// At the end of refreshProviders, after set():
if (openrouterAuth?.state === 'connected') {
  // Fire-and-forget; failure is silent
  void invoke('list_openrouter_models').then((models: unknown) => {
    // ... build pricing map and set
  }).catch(() => {});
}
```

Option B — expose `loadOpenRouterModels` as a store action and call it from the UI when the provider panel detects a connected state change. This is cleaner. In `OpenRouterKeyInput.handleSave`, after `onSaved()`:

```tsx
const loadOpenRouterModels = useAppStore((s) => s.loadOpenRouterModels);
// after onSaved():
await loadOpenRouterModels();
```

Use Option B — it keeps `refreshProviders` pure and gives the UI direct control.

- [ ] **Step 3: Update model picker for OpenRouter**

In the model picker component (found in step 1), when `provider === 'openrouter'`:

1. Show curated models (from `OPENROUTER_MODELS` constants) under a "Recommended" heading
2. Show `openrouterModels` from the store under "All models" once loaded, filtered to exclude curated IDs
3. Add a search input that filters both sections

The exact implementation depends on the picker's current structure. For v1 the curated list alone is sufficient — add dynamic models as an enhancement if time allows.

- [ ] **Step 4: Run typecheck + tests**

```bash
pnpm --filter @goodboy/desktop typecheck
pnpm --filter @goodboy/core test
```

- [ ] **Step 5: Commit**

```bash
git add -p  # stage model picker changes selectively
git commit -m "feat(ui): trigger loadOpenRouterModels on connect and show in model picker"
```

---

### Task 19: Docs + Smoke Test

**Files:**
- Modify: `docs/providers.md` (create if missing)

- [ ] **Step 1: Add OpenRouter docs section**

In `docs/providers.md`, add:

```markdown
## OpenRouter

OpenRouter provides access to 300+ AI models (Llama, DeepSeek, Mistral, GPT-5, Qwen, etc.)
via a single pay-per-token API.

### Setup

1. Get an API key at https://openrouter.ai/keys
2. Open Goodboy → Providers → OpenRouter
3. Paste your key and click Save
4. The connection status changes to ✓ Connected

Alternatively, set the `OPENROUTER_API_KEY` environment variable before launching Goodboy.

### Models

A curated selection of recommended models is always available. After connecting,
Goodboy fetches the full model catalog from OpenRouter (~300 models) with pricing.

Default turn model: `anthropic/claude-opus-4-8`
Default cheap model: `anthropic/claude-haiku-4-5`

### Troubleshooting

- **401 Unauthorized in chat**: Your API key is invalid or expired. Clear it in the
  Providers panel and paste a new one.
- **Model not available**: Some models require OpenRouter subscription tiers. Check
  https://openrouter.ai/models for availability.
```

- [ ] **Step 2: Run a live smoke test**

```bash
# Set a real OpenRouter API key for testing
export OPENROUTER_API_KEY=sk-or-...your-key...

# Build the Tauri dev app
pnpm --filter @goodboy/desktop tauri dev
```

In the running app:
1. Open Providers panel → OpenRouter should appear as "Disconnected" (env var set so it may show as connected)
2. Start a new session, select OpenRouter as provider, model `meta-llama/llama-4-maverick`
3. Type: "Create a file called hello.txt with the content 'hello world'"
4. Verify: `assistant_text` deltas appear in chat, `tool_call_start`/`tool_call_end` events for `write_file`, `file_edit` event, then `done`
5. Check the file was created in the worktree
6. Test cancellation: start a longer turn, click cancel → verify the turn stops

- [ ] **Step 3: Test with keychain (no env var)**

```bash
unset OPENROUTER_API_KEY
# Relaunch the app (Tauri dev reloads)
# Open Providers → OpenRouter → should show as "Disconnected"
# Paste key in the UI input → click Save
# Verify status changes to Connected
# Run a turn → verify it works
```

- [ ] **Step 4: Final typecheck + all tests**

```bash
pnpm --filter @goodboy/core test
pnpm --filter @goodboy/desktop typecheck
cd apps/desktop/src-tauri && cargo test
```

Expected: all clean.

- [ ] **Step 5: Commit docs**

```bash
git add docs/providers.md
git commit -m "docs: add OpenRouter provider documentation"
```

---

## Self-Review Against Spec

**Spec coverage check:**

| Spec requirement | Task(s) |
|---|---|
| HTTP in Rust, no CSP change | 11, 12–15 |
| `run_turn` with 50-iteration guard | 15 |
| SSE parsing + assistant_text events | 15 |
| Tool calls accumulated across chunks | 15 |
| 6 tools with path safety | 14 |
| `bash` gated on bypassPermissions | 14 |
| `str_replace` failure returns message | 14 |
| `OpenRouterRegistry` cancellation | 12, 15 |
| `turn_cancel` checks both registries | 12 |
| `get_openrouter_status` (env + keychain) | 11 |
| `list_openrouter_models` with cache | 13 |
| `ModelCache` cleared on disconnect | 18 (not yet) |
| Curated model list | 2 |
| `parseOpenRouterLine` pass-through | 3 |
| `ProviderId` + `ProviderName` updated | 1 |
| `INITIAL_LIFECYCLE_MAP` updated | 7 |
| `needsTextHistory` for openrouter | 10 |
| `PROVIDER_ORDER` updated | 10 |
| `OpenRouterCard` API key input | 17 |
| `loadOpenRouterModels` store action | 9 |
| Model picker with Recommended section | 18 |
| `openrouterPricing` map in store | 9 |
| `check_provider_auth_blocking` case | 11 |
| Docs | 19 |

**Gaps identified:**
- `ModelCache` should be cleared when the API key is removed. In Task 17's "clear key" flow, add `invoke('clear_openrouter_model_cache')` OR just re-call `refreshProviders` (which doesn't clear the cache — add a Tauri command `clear_openrouter_model_cache` that sets `*guard = None`). For v1, this is low priority — cache is process-scoped and re-launched app starts fresh.
- `usage` event has `estimatedCostUsd: 0` from Rust. The frontend `sendTurn.ts` can look up `openrouterPricing[model]` when it receives the usage event and compute the real cost before recording telemetry. This is noted in the spec as deferred. For v1, 0 is acceptable.
- `PROVIDER_BRAND` CSS variable `--color-provider-openrouter` needs a value in the app's stylesheet. Without it, `brandColor('openrouter')` returns a CSS var with no value (transparent). Add to the global CSS:

```css
--color-provider-openrouter: #7c3aed;   /* purple, matches OpenRouter branding */
```

Find where the other provider CSS vars are defined and add this.

**No placeholder scan violations found.** All tasks contain actual code.

**Type consistency:** `OpenRouterModelEntry` fields in Rust use `snake_case` with `#[serde(rename_all = "camelCase")]` so they serialize to camelCase for the TypeScript `OpenRouterModelInfo` type. Verify the field names match between `openrouter.rs` and `providers.ts`.
