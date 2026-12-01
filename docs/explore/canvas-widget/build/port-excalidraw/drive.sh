#!/bin/zsh
# Usage: drive.sh <tag> <set>: runs the call set and prints one line per answer.
P=<work>/port-excalidraw
cd $P
node drive.mjs $1 $2
DSH_HOME=$P/home node call.mjs @$P/drive-$1-$2.json > /dev/null
echo call-exit=$?
node -e 'const fs=require("fs"); const calls=JSON.parse(fs.readFileSync(process.argv[1])); for (const [,a,out] of calls) { const j=JSON.parse(fs.readFileSync(out)); const b=j.body; const r=b?.result ?? b; console.log((a.action??"describe").padEnd(8), j.isError?"ERR":"ok ", j.ms+"ms", JSON.stringify(r?.lines ?? r?.error ?? r).slice(0,600)) }' $P/drive-$1-$2.json
