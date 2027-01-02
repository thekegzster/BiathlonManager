# Builds (with type-check) and looks for unused code. Run from game/. Good = only the dist/game.js line.
DENO="/c/Program Files/RStudio/resources/app/bin/quarto/bin/tools/x86_64/deno.exe"
( bash tools/build.sh </dev/null 2>&1 | grep -v Check | sed 's/\x1b\[[0-9;]*m//g' | tail -60 ) &
( "$DENO" lint --rules-include=no-unused-vars src --compact </dev/null 2>&1 | grep no-unused-vars ) &
wait
