#!/usr/bin/env bash
set -euo pipefail
here="$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)"
if ! command -v python3 >/dev/null 2>&1; then
  printf '未找到Python3。请安装Python3后重新打开，或由负责人部署此静态包。\n'
  read -r -p '按回车关闭窗口' _reply
  exit 1
fi
exec python3 "$here/serve_demo.py"
