# `@berberine/widget-composio-gmail-demo`

Opt-in demo widget for the Composio data-providers spike. The Cordis row is **disabled by default**.

Enable the row, start the app once with `BERBERINE_COMPOSIO_KEY` in the login shell (Electron main stores it in the Keychain and the Host never gets it), and follow `docs/explore/composio-data-provider/spike-findings.md`.

## Known Limitations and Deferred Work

- Requires `@berberine/data-providers` and a wired Electron consent/browser opener for a full live Connect flow.
- OpenUI program is minimal; polish is out of spike scope.
