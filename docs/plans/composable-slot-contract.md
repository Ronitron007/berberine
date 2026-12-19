# Composable slot: the wire contract between U3 (host) and U4 (page)

Both units build against this file. If one of them must change it, it stops and reports. The other unit must change in the same way.

## Types

```ts
type Value = number | boolean | string | number[]
type Values = Record<string, Value>
// Port: the union in berberine/shell/src/slot/parts.ts (U2, merged). The host keeps an identical copy in
// berberine/widgets/src/composable/types.ts and in berberine/mcp/widget/widget.d.ts, because the widgets package cannot
// import shell's src through the exports map.
interface Drawing { name: string, text: string, before: Values, validated: boolean, validationErrors: string[] }
interface SlotView { drawings: Drawing[], open: string, rev: number, seen: { rev: number, errors: string[] } }
interface SlotState { values: Values, valuesRev: number, readings?: Record<string, string>, slots: Record<string, SlotView> }
type SlotData = SlotState & { ports: Port[] }   // what `get` returns
```

- At most 6 drawings per slot (MAX_DRAWINGS). The oldest goes first.
- The only slot id in v1 is `"main"`. `slot` is optional on slot-scoped actions and defaults to `"main"`. Any other id is refused with the list of ids.

## Actions (names, kinds, args, answers)

| action | kind | args | answer |
|---|---|---|---|
| `get` | query | none | `SlotData` (normalized; flat legacy state reads as nested with `valuesRev: 0`) |
| `guide` | query | none | `{ guide: string }` |
| `look` | query | `{ slot? }` | `{ open, rev, validated, shown: seen.rev === rev, errors, readings, values }` |
| `set` | mutation | `{ values: Record<string, unknown> }` | `{ values: Values, valuesRev: number }`: the WHOLE committed values after `fit()` clamping, from the same update |
| `reset` | mutation | none | `{ values: Values, valuesRev: number }` (whole, same update) |
| `measured` | mutation | `{ readings: Record<string,string> }` | `null` |
| `draw` | mutation | `{ name, screen, slot? }` | `{ rev, validated: true }` |
| `edit` | mutation | `{ change, rev?, slot? }` | `{ rev, validated: true }` |
| `open` | mutation | `{ name, slot? }` | `{ rev }` |
| `drop` | mutation | `{ name, slot? }` | `{ rev }` |
| `seen` | mutation | `{ rev, errors: string[], slot? }` | `null`. It is ignored when `rev` is not the slot's current `rev` |

- `set`, `reset` and a `Look` press (which goes through `set`) raise `valuesRev` by 1. `draw`, `edit`, `open`, `drop`, `seen` and `measured` never change `valuesRev`. `draw`, `edit`, `open` and `drop` raise the slot's `rev` by 1.
- A refusal throws `WidgetError`. The page's `useCall` gets `{ ok: false, error }` (it never rejects). Named refusal: the message starts with `slot-catalog-unavailable`.
- The page sends `set` with `{ values }` only, and sends `open`, `drop` and `seen` with `slot: id`.
- Page repair mode: an open drawing with `validated: false` is never mounted. The page shows its name, its `validationErrors` and "Ask the agent to draw it again", and makes no tool calls.
