#!/bin/bash
B=/workspace/connect-adapter-mr; M="/home/box/mr/.venv/bin/mr --config $B/mr-config.yaml"
for i in $(seq 1 30); do
  if $M guard 2>/dev/null | grep -q '"allow": true'; then
    echo "- [$(date +%H:%M)] guard allows; starting Opus c3 critique" >> $B/PROGRESS.md
    cd $B/plan-o && $M run --repo . --type docs --difficulty hard --route cascade --once --rung O --judge off --yes "$(cat $B/briefs/c3-critique-opus.md)" > $B/mr-logs/c3-critique-opus.log 2>&1 < /dev/null
    echo "EXIT $?" >> $B/mr-logs/c3-critique-opus.log; exit 0
  fi
  sleep 120
done
echo "- [$(date +%H:%M)] c3 gave up waiting for guard" >> $B/PROGRESS.md
