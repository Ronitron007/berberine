#!/bin/sh
# PreToolUse hook for Bash. Before `git commit`, `git push`, or `gh pr create`
# in a berberine worktree, runs `node tools/slop-check.mjs`. Denies the tool
# call on failure. Prints nothing and exits 0 for all other commands.

input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""' 2>/dev/null) || exit 0
printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])(git([[:space:]][^;&|]*)?[[:space:]](commit|push)|gh([[:space:]][^;&|]*)?[[:space:]]pr[[:space:]]+create)([[:space:]]|$)' || exit 0

dir=$(printf '%s' "$input" | jq -r '.cwd // "."' 2>/dev/null)

# Honor `git -C <path>` when present.
git_c=$(printf '%s' "$cmd" | sed -nE 's/.*git[[:space:]]+-C[[:space:]]+"?([^"[:space:];&|]+)"?.*/\1/p' | head -n 1)
if [ -n "$git_c" ] && [ -d "$git_c" ]; then
  dir="$git_c"
fi

root=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null) || root="$dir"
[ -f "$root/tools/slop-check.mjs" ] && [ -f "$root/tools/slop-baseline.json" ] || exit 0

out=$(node "$root/tools/slop-check.mjs" --root "$root" 2>&1)
status=$?
if [ "$status" -ne 0 ]; then
  jq -n --arg reason "berberine Tier-1 slop gate failed in $root. Fix all violations before committing, pushing, or opening a PR:\n$out" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $reason}}'
  exit 0
fi

exit 0
