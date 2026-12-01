#!/bin/zsh
# Usage: pt.sh '[[x,y],...]' : prints the viewport coordinates of page points, space separated.
Q=<work>/port-quickdraw
printf '{ const PTS = %s;\n' "$1" > $Q/js/pt-run.js
cat $Q/js/pt.js >> $Q/js/pt-run.js
printf '\n}\n' >> $Q/js/pt-run.js
cd $Q
timeout 10 node cdp.mjs js @$Q/js/pt-run.js | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).flat().join(" ")))'
