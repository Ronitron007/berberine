#!/bin/zsh
# Usage: find.sh '<selector or text:label>' [click]. Finds an element in the board page and clicks its center with CDP input.
P=<work>/port-excalidraw
cd $P
printf '{ const FIND = %s;\n' "$(node -e 'console.log(JSON.stringify(process.argv[1]))' "$1")" > $P/js/find-run.js
cat $P/js/find.js >> $P/js/find-run.js
printf '\n}\n' >> $P/js/find-run.js
OUT=$(timeout 10 node cdp.mjs js @$P/js/find-run.js)
echo $OUT
if [ "$2" = "click" ]; then
  X=$(node -e 'const o=JSON.parse(process.argv[1]); console.log(o.found ? o.x : "")' "$OUT")
  Y=$(node -e 'const o=JSON.parse(process.argv[1]); console.log(o.found ? o.y : "")' "$OUT")
  [ -n "$X" ] && timeout 10 node cdp.mjs click $X $Y
fi
