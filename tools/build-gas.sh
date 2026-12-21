#!/bin/bash
# core.js・api.js・main.js を Apps Script 用の1ファイルにまとめる
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
{
  echo "// 第一日赤研修医同期会デスク Apps Script（tools/build-gas.sh で生成。直接編集しない）"
  for f in src/core.js src/gas/api.js src/gas/main.js; do
    echo; echo "// ---- $f ----"
    grep -v "^if (typeof module !== 'undefined') module.exports" "$f"
  done
} > dist/apps-script.gs
