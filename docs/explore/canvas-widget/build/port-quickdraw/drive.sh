#!/bin/zsh
# Usage: drive.sh <tag> <set>: runs the call set and prints one line per answer.
Q=<work>/port-quickdraw
cd $Q
node drive.mjs $1 $2
DSH_HOME=$Q/home node call.mjs @$Q/drive-$1-$2.json > /dev/null
echo call-exit=$?
node -e 'const fs=require("fs"); const calls=JSON.parse(fs.readFileSync(process.argv[1])); for (const [,a,out] of calls) { const j=JSON.parse(fs.readFileSync(out)); const b=j.body; const r=b?.result ?? b; console.log((a.action??"describe").padEnd(8), j.isError?"ERR":"ok ", j.ms+"ms", JSON.stringify(r?.lines ?? r?.error ?? r).slice(0,500)) }' $Q/drive-$1-$2.json
