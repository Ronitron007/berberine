# Listening agents in floating window headers `header_presence`

The 28 pt [window header](window-manager.md) shows which MCP clients are waiting for interactions through [widget_await](widget-turn-delivery.md). The signal means an outstanding wait or a short gap between waits. It does not guarantee a reply. The client supplies its name at token issuance. The name is a label, not verified identity. The known ids claude-code, codex, cursor, hermes and antigravity show as Claude Code, Codex, Cursor, Hermes and Antigravity; any other name shows as sent.

## Which waits count

Track only calls that reach a hold after validating slugs and scanning the log. A reset, immediate match, invalid request or zero-duration poll starts no presence. Omitted kinds or a filter including state, call or program qualifies. Installation and removal alone do not. The current API has no window event kind. Actions and excludeSelf still filter delivery.

Omitted slugs cover all live widgets except main, including widgets added during the hold. An explicit list counts each slug once. Removal drops the slug. Separate simultaneous holds count independently, even with one token. On changed or timeout keep each covered slug for 10 seconds. A new hold with the same token replaces one pending count per matching slug without an intermediate update. Unmatched slugs retain their original deadline. Cancellation or error drops that hold immediately. An idle client that stops between calls ages out at the deadline.

## Ownership and display

The MCP plugin keeps presence in memory, outside widget revisions, storage and the change log. It sends a full berberine-watchers snapshot only when grouped counts change. Each live slug maps to a nonempty list of harness names and positive counts. No tokens or client IDs leave the host. Stop cancels all timers. Electron main clears its cache when the MCP route goes away or the host closes, including on a crash. Newly attached bars receive the current snapshot.

Only the isolated header receives watching, watcherLabel and watcherTip. A 6 pt success dot and an 11 pt label follow the title. The first harness stays visible with +N for additional harnesses. Below 240 pt only the dot remains. A single 600 ms entrance pulse respects reduced motion. The existing unfocused hover tooltip lists all harnesses and shows counts above one, for example “Listening: Claude Code (2), Codex”. A change in counts redraws only that tooltip; another control's tooltip stays. Render names as plain text. When idle the indicator occupies no space. The main panel and widget pages are unchanged.

## Acceptance

Exercise wildcard membership, duplicate and overlapping waits, renewal, expiry, cancellation, stop and malformed IPC. Check that a bar opened during a wait shows presence and a host exit clears it. Verify the tooltip without focus, both skin colors, reduced motion, and 80, 239 and 240 pt widths with lock and pin visible.
