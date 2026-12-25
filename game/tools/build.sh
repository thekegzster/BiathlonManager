#!/bin/sh
# Checks the types and puts the game into dist/game.js. Uses the tools that come with RStudio.
cd "$(dirname "$0")/.." || exit 1
B="/c/Program Files/RStudio/resources/app/bin/quarto/bin/tools/x86_64"
"$B/deno.exe" check src/main.ts tools/*.ts tools/compare/*.ts || exit 1
"$B/esbuild.exe" src/main.ts --bundle --format=esm --target=es2023 --charset=utf8 --minify-syntax --minify-whitespace --outfile=dist/game.js --log-level=warning && ls -la dist/game.js
