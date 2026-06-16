# Run Goodboy

## One-time setup

```bash
command -v node >/dev/null || brew install node
command -v pnpm >/dev/null || npm install -g pnpm
test -f "$HOME/.cargo/env" && . "$HOME/.cargo/env"
command -v cargo >/dev/null || curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable --profile minimal
. "$HOME/.cargo/env"
pnpm install
```

## Launch the desktop app

```bash
. "$HOME/.cargo/env"
pnpm tauri:dev
```

The Tauri webview opens automatically. First launch compiles the Rust shell, which can take a couple of minutes. Subsequent launches are fast.

Stop the app with `Ctrl-C` in the terminal that launched it.

## Build a local unsigned app

```bash
. "$HOME/.cargo/env"
pnpm --filter @goodboy/desktop tauri build --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

The local build writes bundles under `apps/desktop/src-tauri/target/release/bundle/`.

`pnpm tauri:build` is for signed release builds and requires `TAURI_SIGNING_PRIVATE_KEY`.

## Optional OpenRouter API key

```bash
export OPENROUTER_API_KEY="sk-or-v1-your-key"
. "$HOME/.cargo/env"
pnpm tauri:dev
```

Without the env var, paste the key in **Settings > Providers > OpenRouter** in the running app.

## Run tests

```bash
pnpm --filter @goodboy/core test
cd apps/desktop/src-tauri
. "$HOME/.cargo/env"
cargo test
```
