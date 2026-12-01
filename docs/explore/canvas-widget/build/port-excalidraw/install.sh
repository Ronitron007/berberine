#!/bin/zsh
# Usage: install.sh <tag>. Installs board/ over MCP and prints the gates.
P=<work>/port-excalidraw
cd $P
DSH_HOME=$P/home node call.mjs widget_install "{\"dir\":\"$P/board\"}" $P/answers/install-$1.json > /dev/null
echo call-exit=$?
node -e 'const j=require(process.argv[1]); const b=j.body; console.log("ms",j.ms,"isError",j.isError); if (b.error) console.log(JSON.stringify(b.error,null,1)); else { for (const g of b.gates) console.log(g.gate,g.ok,g.ms,JSON.stringify(g.diagnostics.slice(0,6)),JSON.stringify(g.warnings.slice(0,6))); console.log("warnings",b.warnings.length,"page",b.page,"application",b.application) }' $P/answers/install-$1.json
