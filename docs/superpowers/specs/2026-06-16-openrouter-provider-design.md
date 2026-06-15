# OpenRouter Provider — Design Spec

**Date:** 2026-06-16
**Branch:** `feature/AddOpenRouterProvider`
**Approach:** Approach B — Native HTTP adapter with Rust-side agentic loop

---

## Context and goal

Goodboy currently orchestrates four providers (Claude, Cursor, Codex, Gemini), all of which are locally installed CLI tools that spawn child processes and run their own agentic loops. OpenRouter is an HTTP API — it has no binary to install. The goal is to add OpenRouter as a fifth provider so users can run agent turns against any model on OpenRouter (Llama, DeepSeek, Mistral, Grok, GPT-5, Qwen, etc.) using a pay-per-token API key.

This is the first "HTTP provider" in Goodboy. It requires a new execution path: instead of spawning a CLI, the Rust backend runs an agentic HTTP loop and executes tools locally.

---

## Architectural constraint

The WebView CSP (`connect-src 'self' ipc: http://ipc.localhost https://api.linear.app`) blocks all outbound HTTP from the frontend. All calls to `https://openrouter.ai` must go through the Rust backend. No CSP changes are needed.

---

## Execution path

```
Frontend: sendTurn() → runTurn({ provider: 'openrouter', ... })
  → invoke('turn_spawn', { args })

Rust turn_spawn (apps/desktop/src-tauri/src/turn.rs):
  if args.provider == Some("openrouter")
    → openrouter::run_turn(app, args, openrouter_registry)   [NEW]
  else
    → spawn_one(...)                                          [UNCHANGED]

openrouter::run_turn (apps/desktop/src-tauri/src/openrouter.rs) [NEW FILE]:
  build messages array
  loop (max 50 iterations):
    POST https://openrouter.ai/api/v1/chat/completions  { stream: true }
    parse SSE stream → emit assistant_text events
    if no tool_calls → emit usage + done → return
    execute tools → emit tool_call_start / tool_call_end / file_edit events
    append assistant message + tool results to messages
    check cancellation

Frontend turn_event listener (apps/desktop/src/features/chat/turn.ts):
  parseOpenRouterLine(line, ctx)   [NEW: JSON deserializer, no state machine]
  → TurnEvent
```

---

## Agentic loop detail

### Message construction

Initial messages array:
```json
[
  { "role": "system", "content": "<args.system_prompt>" },
  { "role": "user",   "content": "<args.prompt>" }
]
```

After each tool-call round, append:
```json
{ "role": "assistant", "content": null, "tool_calls": [ ... ] }
{ "role": "tool", "tool_call_id": "...", "content": "<tool result>" }
```
(one tool message per tool call, even if multiple calls were made in a single round)

### SSE parsing

OpenRouter streams OpenAI-format SSE. Each `data:` line is a JSON object:
- `choices[0].delta.content` — text chunk → emit `assistant_text` delta
- `choices[0].delta.tool_calls[N]` — tool call fragment (may be split across multiple chunks); accumulate by index, then flush at stream end
- `data: [DONE]` — end of stream

Usage is in the final non-`[DONE]` chunk (`usage.prompt_tokens`, `usage.completion_tokens`). Emit a `usage` TurnEvent from these values.

### Cancellation

A new `OpenRouterRegistry` (separate from the existing `ChildRegistry`):
```rust
type CancelTx = tokio::sync::oneshot::Sender<()>;
type OpenRouterRegistry = Arc<Mutex<HashMap<String, CancelTx>>>;
```
- `run_turn` inserts a sender before the loop starts; removes it on completion.
- The existing `turn_cancel` Tauri command checks `OpenRouterRegistry` in addition to `TurnRegistry` (the child process registry). No new cancel command needed.
- The SSE reading loop checks for a cancel signal between chunks via `tokio::select!`.

### Iteration guard

Maximum 50 tool-call rounds. On breach, emit an `error` TurnEvent: `"openrouter agent hit maximum tool-call rounds (50)"` and return.

---

## Tool set

Six tools are defined as OpenAI function schemas in Rust and executed locally. All paths are resolved relative to `args.working_dir`. Paths that escape the worktree (via `..`) return an error to the model instead of executing.

| Tool | Permission gate | TurnEvent emitted |
|---|---|---|
| `read_file(path)` | always allowed | none |
| `write_file(path, content)` | always allowed | `file_edit { editType: 'create' \| 'modify' }` |
| `str_replace(path, old_str, new_str)` | always allowed | `file_edit { editType: 'modify' }` |
| `bash(command)` | `bypassPermissions` only | none |
| `list_directory(path)` | always allowed | none |
| `search_files(pattern, path, recursive?)` | always allowed | none |

**Bash in non-bypass sessions:** the tool result returned to the model is `"bash execution is not available in this permission mode. Use write_file or str_replace to modify files."` The loop continues; the model adapts.

**write_file determinism:** if the file already exists, overwrite. The `file_edit` event uses `editType: 'create'` for new files, `'modify'` for overwrites. Check existence with `std::fs::metadata`.

**str_replace failure:** if `old_str` is not found in the file, return `"str_replace failed: old_str not found in file"` as the tool result (do not panic; the model will retry or fall back to write_file).

**Tool schema names** (must match exactly in the function call responses):
`read_file`, `write_file`, `str_replace`, `bash`, `list_directory`, `search_files`

---

## Event serialization

The Rust loop emits each `TurnEvent` as a JSON string via the existing `TurnEventPayload::Line` variant. Each line is one complete serialized TurnEvent (all fields including `runId` and `at`).

The frontend `parseOpenRouterLine(line, ctx)` parser:
```typescript
// packages/core/src/providers/openrouter/parser.ts
export const parseOpenRouterLine = (line: string, ctx: ParseContext): ReadonlyArray<TurnEvent> => {
  try {
    const ev = JSON.parse(line) as TurnEvent;
    return [ev];
  } catch {
    return [];
  }
};
```

No complex state machine. The Rust side is responsible for constructing well-formed TurnEvent JSON.

---

## Auth and detection

### New Tauri command: `get_openrouter_status`

Resolution order:
1. Read `OPENROUTER_API_KEY` from the process environment (resolved via `command_with_login_env` at startup — the same env replay used for other providers)
2. If not set, look up stored credential in the OS keychain under the `openrouter` credential name (same `provider_credentials.rs` infrastructure)
3. If key found → return `{ state: 'connected', identity: '<redacted key: last 4 chars>' }`
4. If not found → return `{ state: 'disconnected', identity: null }`

No live API validation at launch. Key errors surface as `error` TurnEvents on the first turn (`401 Unauthorized` from OpenRouter maps to an auth error message, which the frontend's `isAuthErrorMessage` regex already catches via the `401` pattern).

### Connect flow (UI → Rust)

User pastes API key in the OpenRouter provider card → frontend calls the existing `store_credential` Tauri command with `provider: 'openrouter'` and `value: <key>` → status refreshes via `get_openrouter_status`.

### No OAuth, no external terminal.

---

## Curated model list (static defaults)

Defined in `packages/core/src/providers/openrouter/constants.ts`. These ship with the binary and require no API call to display. The dynamic model list (see next section) extends this at runtime.

All models use the same OpenAI-compatible `/v1/chat/completions` endpoint regardless of origin. OpenRouter handles translation for Anthropic-format models internally — no special code path needed for `anthropic/*` IDs.

**Turn models** (`tier: 'turn'`):

| id | label | contextWindow | costTier | weight |
|---|---|---|---|---|
| `anthropic/claude-fable-5` | Claude Fable 5 | 1,000,000 | expensive | 90 |
| `anthropic/claude-opus-4-8` | Claude Opus 4.8 | 1,000,000 | expensive | 80 |
| `anthropic/claude-sonnet-4-6` | Claude Sonnet 4.6 | 200,000 | mid | 30 |
| `openai/gpt-5` | GPT-5 | 1,000,000 | expensive | 25 |
| `meta-llama/llama-4-maverick` | Llama 4 Maverick | 1,000,000 | mid | 20 |
| `deepseek/deepseek-r1-0528` | DeepSeek R1 | 164,000 | mid | 18 |
| `x-ai/grok-3-beta` | Grok 3 | 131,072 | expensive | 15 |
| `mistralai/mistral-medium-3` | Mistral Medium 3 | 131,072 | mid | 12 |
| `qwen/qwen3-235b-a22b` | Qwen 3 235B | 131,072 | mid | 10 |

**Cheap models** (`tier: 'cheap'`):

| id | label | contextWindow | costTier |
|---|---|---|---|
| `anthropic/claude-haiku-4-5` | Claude Haiku 4.5 | 200,000 | cheap |
| `meta-llama/llama-4-scout` | Llama 4 Scout | 512,000 | cheap |
| `deepseek/deepseek-chat-v3-0324` | DeepSeek Chat | 64,000 | cheap |
| `openai/gpt-5-mini` | GPT-5 Mini | 1,000,000 | cheap |

Default turn model: `anthropic/claude-fable-5`
Default cheap model: `anthropic/claude-haiku-4-5`

`supportsTools: true`, `supportsStream: true`, `supportsCheapModel: true`

---

## Dynamic model discovery

OpenRouter exposes `GET https://openrouter.ai/api/v1/models` which returns all available models with pricing metadata. Goodboy fetches this list after the user connects so they can browse and select any OpenRouter model, not just the curated defaults.

### New Tauri command: `list_openrouter_models`

- Requires the resolved API key (env var or keychain, same resolution as `get_openrouter_status`).
- `GET https://openrouter.ai/api/v1/models` with `Authorization: Bearer <key>`.
- Maps each entry to a simple `OpenRouterModelEntry` struct:
  ```rust
  pub struct OpenRouterModelEntry {
      pub id: String,
      pub name: String,
      pub context_length: u64,
      pub prompt_price_per_token: f64,   // USD
      pub completion_price_per_token: f64,
  }
  ```
- In-memory cache (`Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>`) inside `openrouter.rs`. Populated on first successful call; cleared when the provider disconnects.
- Returns `Vec<OpenRouterModelEntry>` serialized as JSON to the frontend.

### Frontend type

```typescript
// packages/types/src/provider-registry.ts  (or inline in the providers feature)
type OpenRouterModelInfo = {
  readonly id: string;
  readonly name: string;
  readonly contextLength: number;
  readonly promptPricePerToken: number;
  readonly completionPricePerToken: number;
};
```

### Store state and action

New state in the providers slice:
```typescript
openrouterModels: ReadonlyArray<OpenRouterModelInfo> | null  // null = not yet loaded
```

New action `loadOpenRouterModels()`:
- Calls `invoke('list_openrouter_models')`
- On success: sets `openrouterModels`
- On failure: logs, leaves `openrouterModels` as `null` (curated list is the fallback)
- Triggered automatically when provider status changes to `connected`

### UI model picker

The model picker for OpenRouter shows two sections:
1. **Recommended** — the curated list (always shown, no API call needed); items marked with a badge.
2. **All models** — the dynamic list minus anything already in the curated section, sorted by `name`; shown once `openrouterModels` is loaded.
3. A search input filters both sections by model `id` or `name`.

While the dynamic list is loading, the picker shows the curated section only (no spinner needed — curated is useful immediately).

### Cost tracking

The pricing fields from `list_openrouter_models` resolve the deferred cost tracking open question. When a turn finishes:
- Look up `promptPricePerToken` and `completionPricePerToken` for the model from `openrouterModels` (or a fallback map derived from the curated list constants).
- `estimatedCostUsd = inputTokens * promptPricePerToken + outputTokens * completionPricePerToken`.
- Emit this value in the `usage` TurnEvent (replaces the `0` placeholder).

Store the per-model pricing in a `openrouterPricing: Record<string, { prompt: number; completion: number }>` map in the providers slice, populated from `openrouterModels`. Falls back to `0` for unknown models.

---

## Cargo dependencies

In `apps/desktop/src-tauri/Cargo.toml`, add if not already present:
```toml
reqwest = { version = "0.12", features = ["json", "stream"] }
futures-util = "0.3"
```
`reqwest` for HTTP. `futures-util` for `StreamExt` to consume the SSE byte stream. Manual SSE parsing (split on `\n`, handle `data:` prefix) — no dedicated SSE crate needed.

---

## Complete file change list

This list is ordered by package boundary. Within each package, ordered by dependency (types before consumers).

### `packages/types/src/`

- **`provider-registry.ts`**
  - `ProviderId`: add `'openrouter'`
  - `PROVIDER_API_KEY_ENV`: add `openrouter: 'OPENROUTER_API_KEY'`

- **`provider.ts`**
  - `ProviderName`: add `'openrouter'` (this types `ProviderAdapter.id`)

### `packages/core/src/providers/`

- **`openrouter/`** (new directory)
  - `constants.ts` — model list (see above)
  - `parser.ts` — `parseOpenRouterLine` (JSON pass-through)
  - `adapter.ts` — `OpenRouterAdapter` stub (test-only; `detect()` returns `missing`, `spawn()` throws; matches the pattern of other adapters for test infrastructure)
  - `index.ts` — re-exports `{ OpenRouterAdapter, parseOpenRouterLine }`

- **`capabilities.ts`**
  - `PROVIDER_CAPABILITIES`: add `openrouter` entry using `OPENROUTER_MODELS` from `constants.ts`
  - `ProviderId` record key added

- **`registry.ts`**
  - `createProvider`: add `case 'openrouter': return new OpenRouterAdapter(deps)`
  - `listSupportedProviders`: add `'openrouter'`

### `apps/desktop/src/features/chat/`

- **`turn.ts`**
  - `parseForProvider` switch: add `case 'openrouter': return parseOpenRouterLine(line, ctx)`
  - Import `parseOpenRouterLine` from `@goodboy/core`

### `apps/desktop/src/features/providers/`

- **`providers.ts`**
  - `PROVIDER_LABEL_LOWER`: add `openrouter: 'openrouter'`
  - `PROVIDER_DOCS`: add `openrouter: 'https://openrouter.ai/docs'`
  - `PROVIDER_DEFAULT_BINARY`: add `openrouter: ''` (no binary)
  - `TAURI_GET_CMD`: add `openrouter: 'get_openrouter_status'`

- **`components/OpenRouterCard/`** (new)
  - `index.tsx` — provider card component with API key input field, connection status, model list display
  - Follows the same pattern as existing provider cards (connect/disconnect buttons replaced by key input + save button)

### `apps/desktop/src/store/slices/providers/`

- **`index.ts`** (or new slice files per the slice package convention)
  - New state fields: `openrouterModels`, `openrouterPricing`
  - New action: `loadOpenRouterModels()` — invokes `list_openrouter_models`, sets state
  - Trigger `loadOpenRouterModels()` when the OpenRouter provider status transitions to `connected`

### `apps/desktop/src/store/slices/turn/`

- **`sendTurn.ts`**
  - `needsTextHistory`: add `|| provider === 'openrouter'` (OpenRouter is stateless HTTP; prior turns must be prepended as text)
  - `EFFORT_PROVIDERS`: add `'openrouter'` if effort flags should be passed (as OpenAI reasoning effort param); omit if not for v1
  - Cost calculation: after `usage` event, look up `openrouterPricing[model]` to compute `estimatedCostUsd` before calling `recordUsageTelemetry`

### `apps/desktop/src-tauri/src/`

- **`turn.rs`**
  - `SpawnArgs` struct: add `#[serde(default)] pub provider: Option<String>`
  - `turn_spawn` command body: before calling `spawn_one(...)`, check `if args.provider.as_deref() == Some("openrouter") { return openrouter::run_turn(app, args, state_openrouter).await; }`
  - Add `OpenRouterRegistry` as a managed Tauri state (registered in `lib.rs`/`main.rs`)
  - `turn_cancel` command: check `OpenRouterRegistry` in addition to `TurnRegistry`; send cancel signal if found

- **`openrouter.rs`** (new file)
  - `pub struct OpenRouterRegistry(pub Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>)`
  - `pub struct ModelCache(pub Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>)` — in-memory cache for the dynamic model list; cleared on disconnect
  - `pub struct OpenRouterModelEntry { id, name, context_length, prompt_price_per_token, completion_price_per_token }` — serializable with `#[derive(Serialize)]`
  - `pub async fn run_turn(app: AppHandle, args: SpawnArgs, registry: State<OpenRouterRegistry>) -> Result<(), String>`
  - `pub async fn list_models(api_key: String, cache: State<ModelCache>) -> Result<Vec<OpenRouterModelEntry>, String>` — fetches `/api/v1/models`, populates cache
  - `fn build_tool_schemas() -> Vec<serde_json::Value>` — returns the six tool definitions as OpenAI function schemas
  - `async fn call_openrouter(client: &reqwest::Client, api_key: &str, model: &str, messages: &[serde_json::Value], tools: &[serde_json::Value]) -> Result<SseStream, ...>` — makes the streaming POST request
  - `async fn parse_sse_stream(stream, cancel_rx, app, run_id) -> Result<SseResult, ...>` — reads SSE, emits `assistant_text` events, returns accumulated tool calls + usage
  - `async fn execute_tool(tool_name: &str, input: serde_json::Value, working_dir: &str, permission_mode: &str, app: &AppHandle, run_id: &str, now: fn() -> String) -> String` — dispatches to tool implementations, emits events
  - Individual tool functions: `tool_read_file`, `tool_write_file`, `tool_str_replace`, `tool_bash`, `tool_list_directory`, `tool_search_files`
  - `fn emit_event(app: &AppHandle, run_id: &str, event: serde_json::Value)` — helper that emits `TurnEventPayload::Line` with serialized TurnEvent JSON
  - `fn resolve_api_key(env_key: &str, credential_id: Option<&str>) -> Option<String>` — env var → keychain fallback

- **`providers.rs`**
  - Add `#[tauri::command] pub async fn get_openrouter_status(...) -> ProviderStatusResult`
  - Implement: check env var, fall back to keychain, return auth state

- **`lib.rs`** or **`main.rs`**
  - Register `openrouter::OpenRouterRegistry` as managed state
  - Register `openrouter::ModelCache` as managed state
  - Add `openrouter::list_models` and `providers::get_openrouter_status` to the command handler list

- **`Cargo.toml`**
  - Add `reqwest = { version = "0.12", features = ["json", "stream"] }` if not present
  - Add `futures-util = "0.3"` if not present

### `docs/`

- **`providers.md`**
  - Add `## OpenRouter` section: install (none), connect (paste API key in providers panel), available models, troubleshooting (invalid key shows as auth error in chat)

---

## TODOs for implementation (ordered)

Implementation should proceed in this order. Each block is independently testable before moving to the next.

### Block 1: Type layer

- [ ] `packages/types/src/provider-registry.ts`: add `'openrouter'` to `ProviderId` union and `PROVIDER_API_KEY_ENV`
- [ ] `packages/types/src/provider.ts`: add `'openrouter'` to `ProviderName`
- [ ] Run `pnpm typecheck` — expect errors in all consumers of `ProviderId`/`ProviderName` that need exhaustive handling; fix them as you go through subsequent blocks

### Block 2: Core package

- [ ] Create `packages/core/src/providers/openrouter/constants.ts` with the model list table above
- [ ] Create `packages/core/src/providers/openrouter/parser.ts` with `parseOpenRouterLine`
- [ ] Create `packages/core/src/providers/openrouter/adapter.ts` with stub `OpenRouterAdapter`
- [ ] Create `packages/core/src/providers/openrouter/index.ts` re-exporting both
- [ ] Update `packages/core/src/providers/capabilities.ts` to add `openrouter` entry
- [ ] Update `packages/core/src/providers/registry.ts` to add `openrouter` case
- [ ] Run `pnpm --filter @goodboy/core test` — all existing tests should pass

### Block 3: Desktop TypeScript

- [ ] `apps/desktop/src/features/chat/turn.ts`: add `openrouter` case to `parseForProvider`
- [ ] `apps/desktop/src/features/providers/providers.ts`: add OpenRouter metadata
- [ ] `apps/desktop/src/store/slices/turn/sendTurn.ts`: add `openrouter` to `needsTextHistory`
- [ ] `apps/desktop/src/store/slices/providers/index.ts`: verify `openrouter` is handled (or add it) in any provider-list logic
- [ ] Add `OpenRouterModelInfo` type (to `packages/types/src/provider-registry.ts` or inline in the providers feature)
- [ ] Add `openrouterModels` and `openrouterPricing` state fields to the providers slice
- [ ] Add `loadOpenRouterModels()` action: invokes `list_openrouter_models`, sets `openrouterModels` and builds `openrouterPricing` map
- [ ] Trigger `loadOpenRouterModels()` when provider status transitions to `connected`
- [ ] Run `pnpm --filter @goodboy/desktop typecheck` — should be clean

### Block 4: Rust — auth detection

- [ ] `apps/desktop/src-tauri/src/providers.rs`: implement `get_openrouter_status` command
- [ ] `apps/desktop/src-tauri/Cargo.toml`: add `reqwest` and `futures-util` if absent
- [ ] Register the new command in `lib.rs`/`main.rs`
- [ ] Smoke test: launch dev build, open providers panel — OpenRouter should appear as `missing` (no key set yet), then `connected` after setting `OPENROUTER_API_KEY` in shell and relaunching

### Block 5: Rust — turn execution

- [ ] `apps/desktop/src-tauri/src/turn.rs`: add `provider: Option<String>` to `SpawnArgs`; add `OpenRouterRegistry` managed state; branch in `turn_spawn`; extend `turn_cancel`
- [ ] Create `apps/desktop/src-tauri/src/openrouter.rs`:
  - [ ] `OpenRouterRegistry` type
  - [ ] `ModelCache` type + `OpenRouterModelEntry` struct
  - [ ] `build_tool_schemas()` — all six tools as JSON schemas
  - [ ] `resolve_api_key()` — env var + keychain fallback
  - [ ] `list_models()` Tauri command — GET `/api/v1/models`, cache result, return `Vec<OpenRouterModelEntry>`
  - [ ] `call_openrouter()` — streaming POST (set `Authorization: Bearer <key>`, `HTTP-Referer: https://goodboy.app`, `X-Title: Goodboy`)
  - [ ] `parse_sse_stream()` — content deltas + tool call accumulation + usage
  - [ ] `execute_tool()` — dispatch + path safety check
  - [ ] `tool_read_file()`, `tool_write_file()`, `tool_str_replace()`, `tool_bash()`, `tool_list_directory()`, `tool_search_files()`
  - [ ] `emit_event()` helper
  - [ ] `run_turn()` top-level function with the 50-iteration loop
  - [ ] Cancellation via `OpenRouterRegistry` + `tokio::select!`
- [ ] Register `openrouter` module, `OpenRouterRegistry`, and `ModelCache` in `lib.rs`
- [ ] `cargo build` — must compile clean

### Block 6: UI — provider card

- [ ] Create `apps/desktop/src/features/providers/components/OpenRouterCard/index.tsx`
  - API key paste input (masked)
  - Save / clear button (calls `store_credential` / `delete_credential`)
  - Connection status badge
- [ ] Wire the card into the existing providers panel
- [ ] Test: launch dev build, open providers panel, paste a key, verify status changes to `connected`

### Block 6b: UI — model picker

- [ ] Update the model picker for OpenRouter to show two sections: **Recommended** (curated list, always available) and **All models** (dynamic list once loaded)
- [ ] Add search input that filters both sections by model `id` or `name`
- [ ] Show context window and cost tier next to each model
- [ ] Verify: after connecting, `loadOpenRouterModels()` fires automatically and the full model list appears in the picker

### Block 7: Docs and integration test

- [ ] `docs/providers.md`: add OpenRouter section
- [ ] Run a live turn with a real `OPENROUTER_API_KEY` and a simple coding prompt against `meta-llama/llama-4-maverick` — verify `assistant_text`, `tool_call_*`, `file_edit` events appear in the chat
- [ ] Test cancellation: start a turn, click cancel, verify the loop stops

---

## Open questions / deferred decisions

- **Effort parameter:** OpenRouter supports `reasoning` effort for some models (DeepSeek R1, OpenAI o-series). Whether to surface this via `EFFORT_PROVIDERS` is deferred to Block 3; the infrastructure exists.
- **Multi-turn conversation history:** v1 uses text-prepend (same as Cursor/Codex/Gemini). A future improvement would add a structured `messages` field to `SpawnArgs` so OpenRouter gets proper role-separated history instead of flattened text.
- **Per-call permission prompts:** v1 pre-authorizes based on `permissionMode`. Full `permission_request` / `permission_decision` bidirectional flow (matching Claude CLI) is deferred.
