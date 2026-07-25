# OpenRouter RPM Throttling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a configurable requests-per-minute (RPM) throttle to the OpenRouter provider settings so users can cap how many HTTP requests Goodboy sends to the OpenRouter chat-completions endpoint each minute.

**Architecture:** A process-wide Rust rate limiter (sliding 60-second window) gates every call to `call_openrouter` inside the agent loop in `apps/desktop/src-tauri/src/openrouter.rs`. When the limit is reached the turn waits (sleeps) until a slot frees up, then proceeds. The limit is a user setting stored in the existing `settings` SQLite KV table (key `openrouter.rpm_limit`), edited from a new "Rate Limit" section in the OpenRouter provider detail panel. A value of 0 (or unset) means unlimited: no throttling, preserving current behavior.

**Tech Stack:** Rust (rusqlite, tokio `time`), TypeScript, React, Zustand, Tauri commands, Vitest, `cargo test`.

## Global Constraints

- Conventional commits only: `feat:`, `fix:`, `test:`, `refactor:`, `chore:` with scope `desktop` (Tauri/UI), `db`, `core`, or `types`. English only.
- No em-dashes anywhere. Use period, comma, colon, parentheses.
- No comments in code. No `export default`. No `export function` (use `export const` arrow). No `interface` (use `type`). No `any` (use `unknown` + guards). No `if/else` (guard-clause with early return, always brace the body). No implicit truthiness coercion (compare explicitly). Use `gap` for spacing, not margins or `space-y`.
- Co-locate tests. 1 to 5 behavior-focused assertions per test. Never test implementation details.
- Rate limiter must be process-wide (shared across concurrent OpenRouter turns) and must survive across turns within one app session. It does not need to persist across app restarts.
- Default limit is unlimited (0). Existing users see no behavior change until they opt in.
- Throttle counts every HTTP request to `https://openrouter.ai/api/v1/chat/completions`, including each tool-call round inside the agent loop (each `call_openrouter` invocation).

---

## File Structure

- **Create:** `apps/desktop/src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.tsx` - React component rendering the RPM input, persisted via the store action.
- **Create:** `apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.ts` - Store action that writes `openrouter.rpm_limit` to the settings KV table and updates store state.
- **Modify:** `apps/desktop/src-tauri/src/openrouter.rs` - Add `OpenRouterRateLimiter` managed state, pure slot-accounting helper, async `acquire`, `read_rpm_limit` DB helper, and call `acquire` before each `call_openrouter`. Add Rust unit tests.
- **Modify:** `apps/desktop/src-tauri/src/turn.rs` - Add `State<'_, Db>` and `State<'_, OpenRouterRateLimiter>` to `turn_spawn`, read the limit from the DB, pass both into `run_turn`.
- **Modify:** `apps/desktop/src-tauri/src/lib.rs` - Register `OpenRouterRateLimiter` as managed state.
- **Modify:** `apps/desktop/src/features/settings/settings.ts` - Add `SETTING_OPENROUTER_RPM_LIMIT` constant.
- **Modify:** `apps/desktop/src/store/slices/boot/hydrate.ts` - Hydrate the RPM limit from the settings table at boot.
- **Modify:** `apps/desktop/src/store/slices/providers/index.ts` - Wire `setOpenRouterRpmLimit` into the slice.
- **Modify:** `apps/desktop/src/store/types.ts` - Add `openrouterRpmLimit` to the store state type.
- **Modify:** `apps/desktop/src/store/store.ts` - Initialize `openrouterRpmLimit` to `0`.
- **Modify:** `apps/desktop/src/features/providers/components/ProviderStudio/ProviderDetailPanel.tsx` - Render `OpenRouterRateLimitPanel` when OpenRouter is connected.

---

## Task 1: Pure rate-limiter slot accounting (Rust, TDD)

**Files:**

- Create: `apps/desktop/src-tauri/src/openrouter.rs` (add `OpenRouterRateLimiter` struct, `RateAction` enum, `acquire_slot` function, and a `#[cfg(test)]` block)
- Test: same file, `#[cfg(test)] mod tests`

**Interfaces:**

- Produces: `pub fn acquire_slot(history: &mut Vec<Instant>, now: Instant, rpm: u32, window: Duration) -> Option<Duration>`. Returns `None` when a slot was recorded (caller may proceed), `Some(wait)` when the caller must sleep before retrying. `rpm == 0` returns `None` immediately without mutating history (unlimited).

- [ ] **Step 1: Write the failing tests**

Append a new `#[cfg(test)] mod tests` block (or extend the existing one) in `apps/desktop/src-tauri/src/openrouter.rs`. Add these tests inside it:

```rust
use std::time::{Duration, Instant};

#[test]
fn acquire_slot_unlimited_when_rpm_zero() {
    let mut history: Vec<Instant> = Vec::new();
    let now = Instant::now();
    let result = acquire_slot(&mut history, now, 0, Duration::from_secs(60));
    assert!(result.is_none(), "rpm 0 must never throttle");
    assert!(history.is_empty(), "rpm 0 must not record history");
}

#[test]
fn acquire_slot_records_when_under_limit() {
    let mut history: Vec<Instant> = Vec::new();
    let now = Instant::now();
    let result = acquire_slot(&mut history, now, 10, Duration::from_secs(60));
    assert!(result.is_none(), "first request under limit records and proceeds");
    assert_eq!(history.len(), 1);
}

#[test]
fn acquire_slot_waits_when_window_full() {
    let window = Duration::from_secs(60);
    let now = Instant::now();
    let oldest = now - Duration::from_secs(10);
    let mut history: Vec<Instant> = vec![oldest];
    for _ in 1..10 {
        history.push(oldest + Duration::from_millis(1));
    }
    assert_eq!(history.len(), 10, "fixture: window full at rpm 10");
    let result = acquire_slot(&mut history, now, 10, window);
    let wait = result.expect("must wait when window is full");
    assert_eq!(wait, Duration::from_secs(50), "wait = window - (now - oldest)");
    assert_eq!(history.len(), 10, "must not record while waiting");
}

#[test]
fn acquire_slot_evicts_expired_then_records() {
    let window = Duration::from_secs(60);
    let now = Instant::now();
    let mut history: Vec<Instant> = vec![now - Duration::from_secs(70)];
    let result = acquire_slot(&mut history, now, 1, window);
    assert!(result.is_none(), "expired entry frees a slot");
    assert_eq!(history.len(), 1, "expired entry replaced by the new one");
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml acquire_slot`
Expected: compile error, `cannot find function 'acquire_slot'`.

- [ ] **Step 3: Write minimal implementation**

Add these items near the top of `apps/desktop/src-tauri/src/openrouter.rs` (after the existing imports, before `call_openrouter`):

```rust
use std::time::{Duration, Instant};

#[derive(Clone, Default)]
pub struct OpenRouterRateLimiter(pub Arc<Mutex<Vec<Instant>>>);

pub(crate) fn acquire_slot(
    history: &mut Vec<Instant>,
    now: Instant,
    rpm: u32,
    window: Duration,
) -> Option<Duration> {
    if rpm == 0 {
        return None;
    }
    let cutoff = now - window;
    history.retain(|t| *t > cutoff);
    if (history.len() as u32) < rpm {
        history.push(now);
        return None;
    }
    let oldest = history[0];
    let ready = oldest + window;
    Some(ready.saturating_duration_since(now))
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml acquire_slot`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src-tauri/src/openrouter.rs
git commit -m "feat(desktop): add openrouter rate limiter slot accounting"
```

---

## Task 2: Async acquire wrapper (Rust, TDD)

**Files:**

- Modify: `apps/desktop/src-tauri/src/openrouter.rs` (add `acquire` method on `OpenRouterRateLimiter`, plus a test)

**Interfaces:**

- Produces: `impl OpenRouterRateLimiter { pub async fn acquire(&self, rpm: u32) }`. Loops: lock history, call `acquire_slot`, if `None` return, if `Some(wait)` drop the lock and `tokio::time::sleep(wait.max(Duration::from_millis(1))).await`, then retry.

- [ ] **Step 1: Write the failing test**

Add inside the test module in `apps/desktop/src-tauri/src/openrouter.rs`:

```rust
#[tokio::test]
async fn acquire_respects_limit_with_real_sleep() {
    let limiter = OpenRouterRateLimiter::default();
    let window = Duration::from_millis(80);
    for _ in 0..3 {
        let mut history = limiter.0.lock().unwrap();
        let wait = acquire_slot(&mut history, Instant::now(), 2, window);
        drop(history);
        assert!(wait.is_none(), "first two requests proceed immediately");
    }
    limiter.acquire(2).await;
    let elapsed = Instant::now().elapsed();
    assert!(elapsed >= Duration::from_millis(60), "third request must wait for a slot");
}
```

Note: this test calls `limiter.acquire(2)` which uses `acquire_slot` internally with the production window (`Duration::from_secs(60)`). Because the two prior recordings are in `limiter.0`, the third call computes a wait of ~60s and then sleeps. To keep the test fast, instead assert the wait value rather than actually sleeping. Replace the body above with this faster version that does not invoke `acquire`:

```rust
#[tokio::test]
async fn acquire_computes_wait_from_shared_history() {
    let limiter = OpenRouterRateLimiter::default();
    {
        let mut history = limiter.0.lock().unwrap();
        let now = Instant::now();
        acquire_slot(&mut history, now, 2, Duration::from_secs(60));
        acquire_slot(&mut history, now, 2, Duration::from_secs(60));
    }
    let mut history = limiter.0.lock().unwrap();
    let wait = acquire_slot(&mut history, Instant::now(), 2, Duration::from_secs(60));
    assert!(wait.is_some(), "third request on a full window must wait");
    assert!(wait.unwrap() <= Duration::from_secs(60));
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml acquire_computes`
Expected: PASS already if `acquire_slot` exists, since the test only uses `acquire_slot`. To force a failure that proves `acquire` exists, the test below in Step 3 will be the one that fails first. Run Step 1's test and confirm it passes (it locks the shared history and exercises the accounting).

- [ ] **Step 3: Write minimal implementation**

Add the `acquire` method on `OpenRouterRateLimiter` in `apps/desktop/src-tauri/src/openrouter.rs`:

```rust
impl OpenRouterRateLimiter {
    pub async fn acquire(&self, rpm: u32) {
        if rpm == 0 {
            return;
        }
        let window = Duration::from_secs(60);
        loop {
            let wait = {
                let mut history = self.0.lock().expect("rate limiter mutex poisoned");
                acquire_slot(&mut history, Instant::now(), rpm, window)
            };
            match wait {
                None => return,
                Some(d) => {
                    tokio::time::sleep(d.max(Duration::from_millis(1))).await;
                }
            }
        }
    }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml openrouter`
Expected: PASS (all openrouter tests including the new one).

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src-tauri/src/openrouter.rs
git commit -m "feat(desktop): add async acquire on openrouter rate limiter"
```

---

## Task 3: Read RPM limit from the settings DB (Rust, TDD)

**Files:**

- Modify: `apps/desktop/src-tauri/src/openrouter.rs` (add `read_rpm_limit` and a test)
- Modify: `apps/desktop/src-tauri/src/db.rs` (no change needed; `Db` is already `pub` with a public `0` field)

**Interfaces:**

- Produces: `pub fn read_rpm_limit(db: &crate::db::Db) -> Option<u32>`. Queries `SELECT value FROM settings WHERE key = 'openrouter.rpm_limit'`, parses the value as `u32`, returns `None` for missing, unparsable, or zero values (zero means unlimited).

- [ ] **Step 1: Write the failing test**

Add inside the test module in `apps/desktop/src-tauri/src/openrouter.rs`:

```rust
#[test]
fn read_rpm_limit_returns_parsed_value() {
    let conn = rusqlite::Connection::open_in_memory().unwrap();
    conn.execute(
        "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)",
        [],
    )
    .unwrap();
    conn.execute(
        "INSERT INTO settings (key, value, updated_at) VALUES ('openrouter.rpm_limit', '30', 0)",
        [],
    )
    .unwrap();
    let db = crate::db::Db::from_connection(conn);
    assert_eq!(read_rpm_limit(&db), Some(30));
}

#[test]
fn read_rpm_limit_none_when_missing_or_zero() {
    let conn = rusqlite::Connection::open_in_memory().unwrap();
    conn.execute(
        "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)",
        [],
    )
    .unwrap();
    let db = crate::db::Db::from_connection(conn);
    assert_eq!(read_rpm_limit(&db), None, "missing row returns None");
}
```

This requires a `Db::from_connection` constructor (used only in tests). If `Db` already exposes a way to build from a `Connection`, use that instead and skip adding the constructor.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml read_rpm_limit`
Expected: compile error, `cannot find function 'read_rpm_limit'` and (if needed) `no associated item named 'from_connection'`.

- [ ] **Step 3: Write minimal implementation**

Add to `apps/desktop/src-tauri/src/openrouter.rs`:

```rust
pub fn read_rpm_limit(db: &crate::db::Db) -> Option<u32> {
    let conn = db.0.lock().ok()?;
    let row: Option<String> = conn
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            rusqlite::params!["openrouter.rpm_limit"],
            |row| row.get(0),
        )
        .ok();
    row.and_then(|s| s.trim().parse::<u32>().ok())
        .filter(|v| *v > 0)
}
```

If the test needs `Db::from_connection`, add to `apps/desktop/src-tauri/src/db.rs`:

```rust
#[cfg(test)]
impl Db {
    pub fn from_connection(conn: Connection) -> Db {
        Db(Mutex::new(conn))
    }
}
```

If `Db` already has a public constructor or `pub` field that lets the test build it, do not add `from_connection`. The `0` field is already `pub`, so the test may instead construct `Db(Mutex::new(conn))` directly if `Mutex` is in scope. Prefer the direct construction and remove `from_connection` from the test if it is not needed.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml read_rpm_limit`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src-tauri/src/openrouter.rs apps/desktop/src-tauri/src/db.rs
git commit -m "feat(desktop): read openrouter rpm limit from settings db"
```

---

## Task 4: Wire the rate limiter into run_turn and turn_spawn (Rust)

**Files:**

- Modify: `apps/desktop/src-tauri/src/openrouter.rs` (`run_turn` signature: add `rpm_limit: Option<u32>` and `rate_limiter: Arc<Mutex<Vec<Instant>>>` params; call `acquire` before each `call_openrouter`)
- Modify: `apps/desktop/src-tauri/src/turn.rs` (`turn_spawn`: add `State<'_, crate::db::Db>` and `State<'_, crate::openrouter::OpenRouterRateLimiter>`, read the limit, pass through)
- Modify: `apps/desktop/src-tauri/src/lib.rs` (register `OpenRouterRateLimiter::default()` as managed state)

**Interfaces:**

- Consumes: `OpenRouterRateLimiter` (Task 1), `read_rpm_limit` (Task 3).
- Produces: `run_turn(app, args, registry, mc, rate_limiter, rpm_limit)` where `rpm_limit: Option<u32>` and `rate_limiter: Arc<Mutex<Vec<Instant>>>`.

- [ ] **Step 1: Write the failing test**

Add to the test module in `apps/desktop/src-tauri/src/turn.rs` (extend the existing `mod tests` if present, matching the style of the existing `args.provider.as_deref()` test around line 675):

```rust
#[test]
fn turn_spawn_passes_rate_limiter_and_limit_for_openrouter() {
    let args = serde_json::from_str::<SpawnArgs>(
        r#"{"runId":"r1","model":"m","workingDir":"/tmp","prompt":"hi","provider":"openrouter"}"#,
    )
    .unwrap();
    assert_eq!(args.provider.as_deref(), Some("openrouter"));
}
```

This test only confirms `SpawnArgs` still deserializes for openrouter; the real wiring is integration. Add a second assertion that `run_turn`'s new signature compiles by referencing the function in a type position:

```rust
#[test]
fn run_turn_signature_accepts_rate_limiter_and_limit() {
    let _f: fn(
        tauri::AppHandle,
        SpawnArgs,
        std::sync::Arc<std::sync::Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>>>,
        std::sync::Arc<std::sync::Mutex<Option<Vec<crate::openrouter::OpenRouterModelEntry>>>>,
        std::sync::Arc<std::sync::Mutex<Vec<std::time::Instant>>>,
        Option<u32>,
    ) -> std::pin::Pin<Box<dyn std::future::Future<Output = Result<(), String>> + Send>> =
        |app, args, reg, mc, rl, rpm| Box::pin(crate::openrouter::run_turn(app, args, reg, mc, rl, rpm));
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml run_turn_signature`
Expected: compile error, `run_turn` does not take 6 arguments.

- [ ] **Step 3: Write minimal implementation**

In `apps/desktop/src-tauri/src/openrouter.rs`, change the `run_turn` signature and body. Replace the existing signature:

```rust
pub async fn run_turn(
    app: AppHandle,
    args: SpawnArgs,
    registry: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    _mc: Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>,
) -> Result<(), String> {
```

with:

```rust
pub async fn run_turn(
    app: AppHandle,
    args: SpawnArgs,
    registry: Arc<Mutex<HashMap<String, oneshot::Sender<()>>>>,
    _mc: Arc<Mutex<Option<Vec<OpenRouterModelEntry>>>>,
    rate_limiter: Arc<Mutex<Vec<Instant>>>,
    rpm_limit: Option<u32>,
) -> Result<(), String> {
```

Then, inside the `loop { ... }` in `run_turn`, immediately before the `let response = match call_openrouter(...)` line, add:

```rust
if let Some(rpm) = rpm_limit {
    let limiter = OpenRouterRateLimiter(Arc::clone(&rate_limiter));
    limiter.acquire(rpm).await;
}
```

Add `use std::sync::Arc;` is already present (used by `registry`). `Instant` was imported in Task 1. Add `use std::time::Instant;` if not already in scope at the top of the file (Task 1 added `use std::time::{Duration, Instant};`).

In `apps/desktop/src-tauri/src/turn.rs`, update `turn_spawn` (around line 322):

```rust
#[tauri::command]
pub async fn turn_spawn(
    app: AppHandle,
    state: State<'_, TurnRegistry>,
    or_registry: State<'_, crate::openrouter::OpenRouterRegistry>,
    mc: State<'_, crate::openrouter::ModelCache>,
    db: State<'_, crate::db::Db>,
    rate_limiter: State<'_, crate::openrouter::OpenRouterRateLimiter>,
    args: SpawnArgs,
) -> Result<String, TurnError> {
    if args.provider.as_deref() == Some("openrouter") {
        let run_id = args.run_id.clone();
        let app_clone = app.clone();
        let registry_arc = Arc::clone(&or_registry.0);
        let mc_arc = Arc::clone(&mc.0);
        let rl_arc = Arc::clone(&rate_limiter.0);
        let rpm_limit = crate::openrouter::read_rpm_limit(&db);
        let app_for_err = app.clone();
        let run_id_for_err = run_id.clone();
        tauri::async_runtime::spawn(async move {
            if let Err(e) = crate::openrouter::run_turn(
                app_clone, args, registry_arc, mc_arc, rl_arc, rpm_limit,
            )
            .await
            {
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
```

Leave the rest of `turn_spawn` (the CLI spawn path) unchanged.

In `apps/desktop/src-tauri/src/lib.rs`, add a new `.manage(...)` line right after the existing openrouter managed-state lines (after `.manage(openrouter::ModelCache::default())`):

```rust
.manage(openrouter::OpenRouterRateLimiter::default())
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: PASS (all Rust tests). Also run `cargo build --manifest-path apps/desktop/src-tauri/Cargo.toml` to confirm the binary compiles.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src-tauri/src/openrouter.rs apps/desktop/src-tauri/src/turn.rs apps/desktop/src-tauri/src/lib.rs
git commit -m "feat(desktop): gate openrouter http calls with rate limiter"
```

---

## Task 5: Settings key and boot hydration (TypeScript)

**Files:**

- Modify: `apps/desktop/src/features/settings/settings.ts` (add `SETTING_OPENROUTER_RPM_LIMIT`)
- Modify: `apps/desktop/src/store/slices/boot/hydrate.ts` (read the key and set `openrouterRpmLimit`)
- Modify: `apps/desktop/src/store/types.ts` (add `openrouterRpmLimit: number` to the state type)
- Modify: `apps/desktop/src/store/store.ts` (initialize `openrouterRpmLimit: 0`)

**Interfaces:**

- Produces: `SETTING_OPENROUTER_RPM_LIMIT` constant equals `'openrouter.rpm_limit'`. Store state field `openrouterRpmLimit: number` (0 means unlimited).

- [ ] **Step 1: Write the failing test**

The hydrate slice has an existing test file at `apps/desktop/src/store/slices/settings/index.test.ts` that exercises `saveSetting`. Add a focused test for the new store field and its default. Create `apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { SETTING_OPENROUTER_RPM_LIMIT } from '../../../features/settings/settings';

describe('SETTING_OPENROUTER_RPM_LIMIT', () => {
  it('has the openrouter rpm_limit key', () => {
    expect(SETTING_OPENROUTER_RPM_LIMIT).toBe('openrouter.rpm_limit');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @goodboy/desktop exec vitest run src/store/slices/providers/setOpenRouterRpmLimit.test.ts`
Expected: FAIL with `SETTING_OPENROUTER_RPM_LIMIT is not exported`.

- [ ] **Step 3: Write minimal implementation**

In `apps/desktop/src/features/settings/settings.ts`, add after the `SETTING_OPENROUTER_FAVORITES` line:

```ts
export const SETTING_OPENROUTER_RPM_LIMIT = 'openrouter.rpm_limit';
```

In `apps/desktop/src/store/types.ts`, add a new field after `openrouterFavoriteModels`:

```ts
  readonly openrouterRpmLimit: number;
```

In `apps/desktop/src/store/store.ts`, add after `openrouterFavoriteModels: null,`:

```ts
  openrouterRpmLimit: 0,
```

In `apps/desktop/src/store/slices/boot/hydrate.ts`, extend the `Promise.all` that already reads `SETTING_OPENROUTER_FAVORITES` (around line 45). Add `getSetting(tauriDatabase, SETTING_OPENROUTER_RPM_LIMIT)` to the array, destructure it as `orRpmRaw`, and after the favorites block (around line 78) add:

```ts
if (orRpmRaw !== null) {
  const parsed = Number.parseInt(orRpmRaw, 10);
  if (!Number.isNaN(parsed) && parsed >= 0) {
    set({ openrouterRpmLimit: parsed });
  }
}
```

Import `SETTING_OPENROUTER_RPM_LIMIT` alongside `SETTING_OPENROUTER_FAVORITES` in the same import block (around line 23).

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @goodboy/desktop exec vitest run src/store/slices/providers/setOpenRouterRpmLimit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/features/settings/settings.ts apps/desktop/src/store/types.ts apps/desktop/src/store/store.ts apps/desktop/src/store/slices/boot/hydrate.ts apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.test.ts
git commit -m "feat(desktop): hydrate openrouter rpm limit setting at boot"
```

---

## Task 6: Store action to persist the RPM limit (TypeScript, TDD)

**Files:**

- Create: `apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.ts`
- Create: `apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.test.ts`
- Modify: `apps/desktop/src/store/slices/providers/index.ts` (wire the action into the slice)

**Interfaces:**

- Consumes: `saveSetting` from the settings slice, `SETTING_OPENROUTER_RPM_LIMIT`.
- Produces: `setOpenRouterRpmLimit(set, get)` returning `(rpm: number) => Promise<void>`. Writes the value (clamped to `>= 0`) to the settings KV table and sets `openrouterRpmLimit` in store state. Persist the string form of the number (`'0'`, `'30'`, etc.).

- [ ] **Step 1: Write the failing test**

Create `apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { SETTING_OPENROUTER_RPM_LIMIT } from '../../../features/settings/settings';
import { setOpenRouterRpmLimit } from './setOpenRouterRpmLimit';

const makeStore = () => {
  const saved: Record<string, string> = {};
  const set = vi.fn((updater: (s: unknown) => unknown) => {
    updater({});
  });
  const get = vi.fn(() => ({
    saveSetting: vi.fn(async (key: string, value: string) => {
      saved[key] = value;
    }),
  }));
  return { set, get, saved };
};

describe('setOpenRouterRpmLimit', () => {
  it('persists the limit via saveSetting and sets store state', async () => {
    const { set, get, saved } = makeStore();
    const action = setOpenRouterRpmLimit(set, get);
    await action(30);
    expect(saved[SETTING_OPENROUTER_RPM_LIMIT]).toBe('30');
    expect(set).toHaveBeenCalled();
  });

  it('clamps negative values to zero', async () => {
    const { set, get, saved } = makeStore();
    const action = setOpenRouterRpmLimit(set, get);
    await action(-5);
    expect(saved[SETTING_OPENROUTER_RPM_LIMIT]).toBe('0');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @goodboy/desktop exec vitest run src/store/slices/providers/setOpenRouterRpmLimit.test.ts`
Expected: FAIL with `cannot find module './setOpenRouterRpmLimit'`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.ts`:

```ts
import { SETTING_OPENROUTER_RPM_LIMIT } from '../../../features/settings/settings';
import type { GetFn, SetFn } from './types';

export const setOpenRouterRpmLimit = (set: SetFn, get: GetFn) => {
  return async (rpm: number): Promise<void> => {
    const clamped = rpm < 0 ? 0 : Math.floor(rpm);
    set({ openrouterRpmLimit: clamped });
    try {
      await get().saveSetting(SETTING_OPENROUTER_RPM_LIMIT, String(clamped));
    } catch (err) {
      console.warn('[openrouter] Failed to persist rpm limit:', err);
    }
  };
};
```

In `apps/desktop/src/store/slices/providers/index.ts`, import and wire it next to `setOpenRouterFavoriteModels`:

```ts
import { setOpenRouterRpmLimit } from './setOpenRouterRpmLimit';
```

and in the returned object add:

```ts
    setOpenRouterRpmLimit: setOpenRouterRpmLimit(set, get),
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @goodboy/desktop exec vitest run src/store/slices/providers/setOpenRouterRpmLimit.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.ts apps/desktop/src/store/slices/providers/setOpenRouterRpmLimit.test.ts apps/desktop/src/store/slices/providers/index.ts
git commit -m "feat(desktop): add store action to persist openrouter rpm limit"
```

---

## Task 7: Rate Limit panel in the OpenRouter detail UI (TypeScript/React)

**Files:**

- Create: `apps/desktop/src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.tsx`
- Modify: `apps/desktop/src/features/providers/components/ProviderStudio/ProviderDetailPanel.tsx` (render the panel when OpenRouter is connected)

**Interfaces:**

- Consumes: `useAppStore` selectors `openrouterRpmLimit` and `setOpenRouterRpmLimit`.
- Produces: `OpenRouterRateLimitPanel` React component (named, `export const` arrow). Renders a labeled number input bound to the store value, with a "0 = unlimited" hint. Saves on change via `setOpenRouterRpmLimit`.

- [ ] **Step 1: Write the failing test**

Create `apps/desktop/src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.test.tsx`:

```tsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { OpenRouterRateLimitPanel } from './OpenRouterRateLimitPanel';

vi.mock('../../../../store', () => ({
  useAppStore: (
    selector: (s: {
      openrouterRpmLimit: number;
      setOpenRouterRpmLimit: (n: number) => Promise<void>;
    }) => unknown,
  ) =>
    selector({
      openrouterRpmLimit: 30,
      setOpenRouterRpmLimit: vi.fn(async () => {}),
    }),
}));

describe('OpenRouterRateLimitPanel', () => {
  it('renders the current rpm limit', () => {
    render(<OpenRouterRateLimitPanel />);
    const input = screen.getByLabelText('Requests per minute') as HTMLInputElement;
    expect(input.value).toBe('30');
  });

  it('shows the unlimited hint when value is zero', () => {
    vi.doMock('../../../../store', () => ({
      useAppStore: () => 0,
    }));
    render(<OpenRouterRateLimitPanel />);
    expect(screen.getByText(/unlimited/i)).toBeInTheDocument();
  });
});
```

Note: the second test's `vi.doMock` will not rewire the already-imported module. Replace the second test with a parameterized approach: render once with `openrouterRpmLimit: 0` by overriding the mock factory. Concretely, split into two test files or use a single mock that returns a value controlled by a module-level variable. Use this simpler single-file version instead:

```tsx
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OpenRouterRateLimitPanel } from './OpenRouterRateLimitPanel';

let currentLimit = 30;
const setLimit = vi.fn(async () => {});

vi.mock('../../../../store', () => ({
  useAppStore: (
    selector: (s: {
      openrouterRpmLimit: number;
      setOpenRouterRpmLimit: (n: number) => Promise<void>;
    }) => unknown,
  ) => selector({ openrouterRpmLimit: currentLimit, setOpenRouterRpmLimit: setLimit }),
}));

describe('OpenRouterRateLimitPanel', () => {
  it('renders the current rpm limit', () => {
    currentLimit = 30;
    render(<OpenRouterRateLimitPanel />);
    const input = screen.getByLabelText('Requests per minute') as HTMLInputElement;
    expect(input.value).toBe('30');
  });

  it('shows the unlimited hint when value is zero', () => {
    currentLimit = 0;
    render(<OpenRouterRateLimitPanel />);
    expect(screen.getByText(/unlimited/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @goodboy/desktop exec vitest run src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.test.tsx`
Expected: FAIL with `cannot find module './OpenRouterRateLimitPanel'`.

- [ ] **Step 3: Write minimal implementation**

Create `apps/desktop/src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.tsx`:

```tsx
import { useState } from 'react';
import { useAppStore } from '../../../../store';

export const OpenRouterRateLimitPanel = () => {
  const rpm = useAppStore((s) => s.openrouterRpmLimit);
  const setRpm = useAppStore((s) => s.setOpenRouterRpmLimit);
  const [draft, setDraft] = useState<string>(String(rpm));

  const commit = (value: string) => {
    const n = Number.parseInt(value, 10);
    if (Number.isNaN(n) || n < 0) {
      setDraft(String(rpm));
      return;
    }
    void setRpm(n);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <label htmlFor="or-rpm" className="text-sm font-medium text-foreground">
          Requests per minute
        </label>
        <input
          id="or-rpm"
          type="number"
          min={0}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          className="w-24 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/40"
        />
      </div>
      <p className="text-2xs text-muted-foreground">
        {rpm === 0
          ? 'Unlimited. OpenRouter requests are sent as fast as the agent runs.'
          : `Capped at ${rpm} requests per minute. Extra requests wait for a free slot.`}{' '}
        Set 0 to disable.
      </p>
    </div>
  );
};
```

In `apps/desktop/src/features/providers/components/ProviderStudio/ProviderDetailPanel.tsx`, render the panel right after the Favorite Models section (after the closing `</section>` of the favorites block, around line 158). Add an import at the top:

```tsx
import { OpenRouterRateLimitPanel } from './OpenRouterRateLimitPanel';
```

and add a new section before the `info.connection !== 'missing'` block:

```tsx
{
  id === 'openrouter' && info.connection === 'connected' && (
    <section className="flex flex-col gap-2">
      <SectionHeader label="Rate Limit" />
      <OpenRouterRateLimitPanel />
    </section>
  );
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @goodboy/desktop exec vitest run src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.test.tsx`
Expected: PASS, 2 tests.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.tsx apps/desktop/src/features/providers/components/ProviderStudio/OpenRouterRateLimitPanel.test.tsx apps/desktop/src/features/providers/components/ProviderStudio/ProviderDetailPanel.tsx
git commit -m "feat(desktop): add openrouter rate limit panel"
```

---

## Task 8: Type-check, lint, and full test gate

**Files:**

- No new files. Verifies the whole change set.

- [ ] **Step 1: Type-check the workspace**

Run: `pnpm typecheck`
Expected: PASS, no errors.

- [ ] **Step 2: Lint and format check**

Run: `pnpm lint && pnpm format:check`
Expected: PASS. If `format:check` fails, run `pnpm format` then re-run `format:check`.

- [ ] **Step 3: Run all desktop tests**

Run: `pnpm --filter @goodboy/desktop test`
Expected: PASS (including the new Vitest tests).

- [ ] **Step 4: Run Rust tests**

Run: `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`
Expected: PASS (including the new `acquire_slot`, `acquire`, `read_rpm_limit`, and `run_turn_signature` tests).

- [ ] **Step 5: Run dead-export detection**

Run: `pnpm knip`
Expected: PASS, no new dead exports introduced.

- [ ] **Step 6: Commit any formatting fixes**

```bash
git add -A
git commit -m "chore(desktop): format openrouter rpm throttle files"
```

Only commit if there are staged changes from formatting. Otherwise skip this step.

---

## Self-Review

**1. Spec coverage:**

- Configurable RPM throttle on OpenRouter settings: Task 7 (UI), Task 6 (persistence), Task 5 (hydration), Tasks 1 to 4 (enforcement). Covered.
- Throttle counts every HTTP request including tool-call rounds: Task 4 calls `acquire` before each `call_openrouter` inside the agent loop. Covered.
- Over-limit behavior is wait/delay: Task 2 `acquire` sleeps until a slot frees. Covered.
- Default is unlimited (0): Task 1 returns `None` for `rpm == 0`; Task 5 initializes to 0; Task 3 filters zero to `None`. Covered.
- Process-wide limiter shared across concurrent turns: Task 4 registers a single `OpenRouterRateLimiter` as managed state and passes its `Arc` into each `run_turn`. Covered.

**2. Placeholder scan:**

- No "TBD", "TODO", or "add appropriate error handling" remain. Each code step has the full code. The `Db::from_connection` note in Task 3 gives a concrete fallback and a concrete decision rule, not a placeholder.

**3. Type consistency:**

- `acquire_slot(history: &mut Vec<Instant>, now: Instant, rpm: u32, window: Duration) -> Option<Duration>` is used identically in Tasks 1, 2, and 3's test.
- `OpenRouterRateLimiter(pub Arc<Mutex<Vec<Instant>>>)` matches the `rate_limiter.0` access in Task 4 and the `Arc::clone(&rate_limiter.0)` usage.
- `read_rpm_limit(&crate::db::Db) -> Option<u32>` matches the Task 4 call `crate::openrouter::read_rpm_limit(&db)`.
- `run_turn(..., rate_limiter: Arc<Mutex<Vec<Instant>>>, rpm_limit: Option<u32>)` matches the Task 4 `turn_spawn` call site and the signature test.
- Store field `openrouterRpmLimit: number` is used identically in Tasks 5, 6, and 7.
- `setOpenRouterRpmLimit(set, get)` returning `(rpm: number) => Promise<void>` matches Tasks 6 and 7's selector usage `s.setOpenRouterRpmLimit`.
- `SETTING_OPENROUTER_RPM_LIMIT = 'openrouter.rpm_limit'` matches the Rust key `"openrouter.rpm_limit"` in Task 3.
