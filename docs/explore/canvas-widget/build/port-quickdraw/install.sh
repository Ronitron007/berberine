#!/bin/zsh
# Usage: install.sh <tag>. Installs quickboard/ over MCP and prints the gates. Counts installs in installs.count.
Q=<work>/port-quickdraw
cd $Q
N=$(( $(cat $Q/installs.count 2>/dev/null || echo 0) + 1 ))
if [ $N -gt 10 ]; then echo "install limit reached"; exit 3; fi
echo $N > $Q/installs.count
echo "install #$N ($1)"
DSH_HOME=$Q/home node call.mjs widget_install "{\"dir\":\"$Q/quickboard\"}" $Q/answers/install-$1.json > /dev/null
echo call-exit=$?
node -e 'const j=require(process.argv[1]); const b=j.body; console.log("ms",j.ms,"isError",j.isError); if (b.error) console.log(JSON.stringify(b.error,null,1)); else { for (const g of b.gates) console.log(g.gate,g.ok,g.ms,JSON.stringify(g.diagnostics.slice(0,6)),JSON.stringify(g.warnings.slice(0,6))); console.log("warnings",b.warnings.length,"page",b.page,"application",b.application) }' $Q/answers/install-$1.json
