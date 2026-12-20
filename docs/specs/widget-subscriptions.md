# Widget subscriptions

A widget can keep a value in sync with another widget while both run in the same host. No agent, open window or timer is required. The source chooses which queries to share. Use a subscription for a current value such as a brand colour. Use the change feed for individual button presses.

## Example

In the `brand` widget, put this query in `actions`. Return only the data other widgets should receive. A shared query must accept `{}` and return a small JSON value.

```ts
{
  name: 'palette', kind: 'query', shared: true,
  handler: (_, w) => w.state.hue,
}
```

In the `poster` widget, add the subscription to the definition and the mutation to its actions. A second subscriber can use the same query. A subscriber can also publish a shared query of its own.

```ts
ctx.widgets.register({
  slug: 'poster',
  title: 'Poster',
  initialState: { hue: 0 },
  program: 'root = Card([Stat("Hue", s.hue)])\ns = Query("get", {}, {hue: 0})',
  subscriptions: [{ source: 'brand', query: 'palette', mutation: 'paint' }],
  actions: [
    { name: 'get', kind: 'query', handler: (_, w) => w.state },
    {
      name: 'paint', kind: 'mutation',
      args: z.object({ value: z.number().min(0).max(360) }),
      handler: ({ value }, w) => w.update((state) => ({ ...state, hue: value })),
    },
  ],
})
```

## Delivery

- The host calls the query on connection and after committed source state changes. It sends the answer as `{ value }` through the target's normal mutation queue. The change feed identifies the caller as `subscription:<source>`.
- Each link runs one query or delivery at a time. Rapid changes can coalesce. A result equal to the last successfully delivered result on that connection is skipped. Reconnection sends the current result again, so use an idempotent setter.
- A missing source leaves the target at its last value. Registering the source activates the link. Unloading the target removes its listener. An answer from a previous registration is discarded. Already admitted mutations follow the normal queue and shutdown rules.
- The installer checks names, duplicate links, self-links and local mutation declarations without running another widget. The host rejects cycles at registration, including links through waiting replacements. A missing or unshared query, invalid arguments or handler failure logs a warning. The next source commit or reconnect tries again. A subscriber failure does not roll back the source.
- Sharing opts a query into this mechanism for all local widgets. It does not restrict direct calls to existing actions. Validate incoming values and avoid exposing private data.
