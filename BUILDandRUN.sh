#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_PATH="$ROOT_DIR/apps/desktop/src-tauri/target/release/goodboy-desktop"

cd "$ROOT_DIR"

if ! command -v node >/dev/null 2>&1; then
  brew install node
fi

if ! command -v pnpm >/dev/null 2>&1; then
  npm install -g pnpm
fi

if [[ -f "$HOME/.cargo/env" ]]; then
  . "$HOME/.cargo/env"
fi

if ! command -v cargo >/dev/null 2>&1; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable --profile minimal
  . "$HOME/.cargo/env"
fi

pnpm install
pnpm --filter @goodboy/desktop tauri build --no-bundle
"$APP_PATH"
