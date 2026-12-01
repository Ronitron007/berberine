#!/bin/zsh
# Runs each gesture step in the canvas window, then reads the stored view with widget_call get.
S=<work>/create-spike
cd $S
OUT=$S/answers/controls/$1
mkdir -p $OUT
shift
for step in "$@"; do
  name=${step//:/-}
  node cdp.mjs $step > $OUT/$name.cdp.json
  DSH_HOME=$S/home node call.mjs widget_call '{"slug":"canvas","action":"get","args":{}}' $OUT/$name.get.json > /dev/null
  node -e 'const c=require(process.argv[1]); const g=require(process.argv[2]).body.result; console.log(c.step.padEnd(14), "moved="+c.windowMoved, "panel="+c.diag1.lastPanel, "changes="+(c.diag1.controlChanges-c.diag0.controlChanges), "writes="+(c.diag1.viewWrites-c.diag0.viewWrites), "board="+JSON.stringify(c.diag1.board), "view="+JSON.stringify(g.view))' $OUT/$name.cdp.json $OUT/$name.get.json
done
