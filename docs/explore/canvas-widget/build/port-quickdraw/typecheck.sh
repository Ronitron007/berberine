#!/bin/zsh
# Local copies of the type gates. page: page/ next to node_modules links to the kit core and extras (as page-gate.ts stages it).
# host: src/ with the tsconfig of creation.ts writeConfigs (widget.d.ts + zod path).
Q=<work>/port-quickdraw
R=<repo>
K=$Q/home/deepwidgets/kit/current/node_modules
rm -rf $Q/tc
mkdir -p $Q/tc/node_modules $Q/tch
cp -R $Q/quickboard/page $Q/tc/page
for n in react react-dom @types/react @types/react-dom @openuidev/react-lang zod @deepwidgets/widget-kit @deepwidgets/shell @quickdrawjs/react @quickdrawjs/core; do
  mkdir -p $(dirname $Q/tc/node_modules/$n)
  ln -sfn $(realpath $K/$n) $Q/tc/node_modules/$n
done
printf "declare module '*.css' {}\n" > $Q/tc/page-env.d.ts
cat > $Q/tc/tsconfig.json <<J
{"compilerOptions":{"target":"es2024","module":"esnext","moduleResolution":"bundler","jsx":"react-jsx","strict":true,"noEmit":true,"skipLibCheck":true,"allowImportingTsExtensions":true,"types":[],"lib":["es2024","dom","dom.iterable"]},"files":["page-env.d.ts"],"include":["page/**/*"]}
J
cd $Q/tc
node $R/node_modules/typescript/bin/tsc -p tsconfig.json
echo page-tsc-exit=$?
rm -rf $Q/tch/src
cp -R $Q/quickboard/src $Q/tch/src
ZOD=$(realpath $K/zod)
cat > $Q/tch/tsconfig.json <<J
{"compilerOptions":{"target":"es2024","module":"esnext","moduleResolution":"bundler","strict":true,"noEmit":true,"skipLibCheck":true,"types":[],"lib":["es2024","dom"],"paths":{"zod":["$ZOD"]}},"files":["$R/deepwidgets/mcp/widget/widget.d.ts"],"include":["src/**/*"]}
J
cd $Q/tch
node $R/node_modules/typescript/bin/tsc -p tsconfig.json
echo host-tsc-exit=$?
