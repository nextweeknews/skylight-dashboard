#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export VITE_BOARD_VERSION="${1:-local}"
npm run build
./node_modules/.bin/esbuild android/parse-calendar.js --bundle --minify --target=chrome109 --outfile=dist/parser.js
node --input-type=module -e 'import {writeFileSync} from "node:fs"; writeFileSync("dist/version.json",JSON.stringify({version:process.env.VITE_BOARD_VERSION,hostApi:1}))'
(cd dist && zip -q -r -FS ../board.zip index.html assets parser.js version.json)
