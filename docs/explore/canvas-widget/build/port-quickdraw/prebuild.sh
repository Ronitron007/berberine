#!/bin/zsh
# Local pre-check of the page-build gate: runs deepwidgets/mcp/lib/page-build-child.js on the staging copy that
# typecheck.sh makes ($Q/tc: page/ next to node_modules links), with the job of page-gate.ts buildGate.
Q=<work>/port-quickdraw
R=<repo>
rm -rf $Q/tc/out $Q/tc/env $Q/tc/vite-cache
mkdir -p $Q/tc/env
cat > $Q/tc/build-job.json <<J
{"root":"$Q/tc/page","modules":"$Q/tc/node_modules","outDir":"$Q/tc/out","base":"/widget/quickboard/","emptyDir":"$Q/tc/env","cacheDir":"$Q/tc/vite-cache",
"allowed":["react","react/jsx-runtime","react/jsx-dev-runtime","react-dom","react-dom/client","@openuidev/react-lang","@deepwidgets/widget-kit","@deepwidgets/shell/library","zod","vite/modulepreload-polyfill","@quickdrawjs/core","@quickdrawjs/react"],
"allowedPrefixes":["@deepwidgets/shell/ui/","@deepwidgets/shell/components/","@quickdrawjs/core/","@quickdrawjs/react/"]}
J
cd $Q/tc
env -i PATH=$PATH ELECTRON_RUN_AS_NODE=1 NODE_ENV=production node $R/deepwidgets/mcp/lib/page-build-child.js $Q/tc/build-job.json > $Q/tc/build.out 2> $Q/tc/build.err
echo build-exit=$?
grep '^RESULT' $Q/tc/build.out | cut -c1-1500
tail -5 $Q/tc/build.err
du -sh $Q/tc/out
find $Q/tc/out -type f -exec ls -l {} \; | awk '{print $5, $9}'
