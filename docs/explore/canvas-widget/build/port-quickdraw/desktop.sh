#!/bin/zsh
# Runs the dev desktop app with the spike home and user data, its own debug ports, and its own MCP port.
Q=<work>/port-quickdraw
R=<repo>
cd $R
export DSH_HOME=$Q/home
export DSH_DESKTOP_USER_DATA_DIR=$Q/userdata
export DSH_DESKTOP_MAIN_INSPECT_PORT=47773
export DSH_DESKTOP_RENDERER_DEBUG_PORT=47772
export DSH_DESKTOP_HOST_INSPECT_PORT=47774
export DEEPWIDGETS_MCP_PORT=47775
export DSH_DESKTOP_OPEN_DEVTOOLS=0
export OPENUI_TELEMETRY_DISABLED=1
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
exec corepack pnpm run start:desktop > $Q/desktop.log 2>&1
