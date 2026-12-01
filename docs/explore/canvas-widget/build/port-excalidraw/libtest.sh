#!/bin/zsh
# Select the api element, open the context menu, Add to library, then open the library and count its items.
P=<work>/port-excalidraw
cd $P
timeout 10 node cdp.mjs click 242 307
sleep 0.3
timeout 10 node cdp.mjs js @$P/js/rclick.js
sleep 0.5
zsh find.sh 'text:Add to library' click
sleep 0.5
zsh find.sh '.sidebar-trigger, .default-sidebar-trigger' click
sleep 0.6
timeout 10 node cdp.mjs js 'JSON.stringify({units: document.querySelectorAll(".library-unit").length, text: document.querySelector(".sidebar")?.innerText?.slice(0,200)})'
timeout 10 node cdp.mjs shot $P/shots/library.png
