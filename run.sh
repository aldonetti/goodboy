#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Ensure Rust toolchain is on PATH
export PATH="$HOME/.cargo/bin:$PATH"

echo "==> Building and running Goodboy (Tauri dev mode)..."
pnpm tauri:dev
