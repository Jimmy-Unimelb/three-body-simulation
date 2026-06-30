#!/bin/zsh
set -e

cd "$(dirname "$0")"

CODEX_NODE_DIR="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
CODEX_PNPM="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/pnpm"

if command -v pnpm >/dev/null 2>&1; then
  PNPM_BIN="$(command -v pnpm)"
elif [ -x "$CODEX_PNPM" ]; then
  PNPM_BIN="$CODEX_PNPM"
  export PATH="$CODEX_NODE_DIR:$PATH"
else
  echo "找不到 pnpm。请先安装 Node.js/pnpm，或在 Codex 里启动本项目。"
  read "?按回车关闭..."
  exit 1
fi

"$PNPM_BIN" install
"$PNPM_BIN" run open -- --port 5173
