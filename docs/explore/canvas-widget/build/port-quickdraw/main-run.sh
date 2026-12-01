#!/bin/zsh
# Usage: main-run.sh '<expr>': logs the expression and its time to main-expressions.log, then runs it in Electron main.
Q=<work>/port-quickdraw
printf '%s\t%s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> $Q/main-expressions.log
cd $Q
timeout 15 node main-js.mjs "$1"
