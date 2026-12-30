#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
 echo "请先安装 Node.js 22 或更新版本。"
 exit 1
fi
exec node scripts/setup.cjs "$@"
