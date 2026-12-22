#!/bin/bash
# 画面を1ファイルにまとめ、合言葉で暗号化して公開用 index.html を作る
# 使い方: DOKIKAI_PASS=合言葉 DOKIKAI_API=https://script.google.com/... bash tools/build.sh [出力先]
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-index.html}"
: "${DOKIKAI_PASS:?DOKIKAI_PASS（合言葉）を指定してください}"
: "${DOKIKAI_API:?DOKIKAI_API（Apps Script の URL）を指定してください}"
mkdir -p dist
node - <<'JS'
const fs=require('fs'),crypto=require('crypto');
let h=fs.readFileSync('src/web/index.html','utf8');
const key=crypto.createHash('sha256').update(process.env.DOKIKAI_PASS,'utf8').digest('hex');
const put=(a,b)=>{if(!h.includes(a))throw new Error('置き場所がありません: '+a);h=h.split(a).join(b)};
put('__DOKIKAI_API__',JSON.stringify(process.env.DOKIKAI_API).slice(1,-1));
put('__DOKIKAI_KEY__',key);
put('/*__CORE__*/',fs.readFileSync('src/core.js','utf8').replace(/<\/script/gi,'<\\/script'));
put('/*__APP__*/',fs.readFileSync('src/web/app.js','utf8').replace(/<\/script/gi,'<\\/script'));
fs.writeFileSync('dist/plain.html',h);
JS
rm -rf dist/enc
npx --yes staticrypt@3.5.4 dist/plain.html -p "$DOKIKAI_PASS" --short -d dist/enc \
  --template-title "第一日赤研修医同期会デスク" \
  --template-instructions "ヒント：院長" \
  --template-button "入る" \
  --template-placeholder "合言葉" \
  --template-remember "この端末で合言葉を覚える" \
  --template-error "合言葉が違います" \
  --template-color-primary "#ff5a4e" \
  --template-color-secondary "#fff1ef" >/dev/null
node -e '
const fs=require("fs");let h=fs.readFileSync("dist/enc/plain.html","utf8");
h=h.replace(/<head>/i,"<head>\n<meta name=\"robots\" content=\"noindex, nofollow\">");
h=h.replace(/<html[^>]*>/i,"<html lang=\"ja\">");
h=h.replace("<p class=\"staticrypt-title\">第一日赤研修医同期会デスク</p>","<p class=\"staticrypt-title\">第一日赤研修医<br>同期会デスク</p>");
fs.writeFileSync(process.argv[1],h);' "$OUT"
echo "作成: $OUT"
