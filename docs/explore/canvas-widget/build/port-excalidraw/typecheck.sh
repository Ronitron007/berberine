#!/bin/zsh
# Local copy of the page-types gate staging: page/ next to node_modules links to the kit core and extras, same tsconfig.
P=<work>/port-excalidraw
R=<repo>
K=$P/home/deepwidgets/kit/current/node_modules
mkdir -p $P/tc/node_modules
rm -rf $P/tc/page
cp -R $P/board/page $P/tc/page
for n in react react-dom @types/react @types/react-dom @openuidev/react-lang zod @deepwidgets/widget-kit @deepwidgets/shell @excalidraw/excalidraw; do
  mkdir -p $(dirname $P/tc/node_modules/$n)
  ln -sfn $(realpath $K/$n) $P/tc/node_modules/$n
done
printf "declare module '*.css' {}\n" > $P/tc/page-env.d.ts
cat > $P/tc/tsconfig.json <<EOF
{"compilerOptions":{"target":"es2024","module":"esnext","moduleResolution":"bundler","jsx":"react-jsx","strict":true,"noEmit":true,"skipLibCheck":true,"allowImportingTsExtensions":true,"types":[],"lib":["es2024","dom","dom.iterable"]},"files":["page-env.d.ts"],"include":["page/**/*"]}
EOF
cd $P/tc
node $R/node_modules/typescript/bin/tsc -p tsconfig.json
echo tsc-exit=$?
