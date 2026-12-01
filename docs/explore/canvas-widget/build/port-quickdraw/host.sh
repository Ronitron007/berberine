#!/bin/zsh
# Runs a CLI host (profile web) on an OS-picked port with the spike home. The host writes home/deepwidgets/mcp.json.
Q=<work>/port-quickdraw
R=<repo>
cd $Q/home
export DSH_HOME=$Q/home
export OPENUI_TELEMETRY_DISABLED=1
exec node $R/apps/cli/lib/bin.js --profile web --host 127.0.0.1 --port 0 --no-open > $Q/host.log 2>&1
