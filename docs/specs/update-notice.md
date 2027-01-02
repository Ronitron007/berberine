# The update widget `update_notice`

On 2026-12-23 the operator asked for this in the feature requests (request 23). Check for Updates downloads the new version. The prompt to update is an internal widget. It comes on the dock, the operator takes an action, and it goes. The updater is the first one.

## Where it runs `update_notice.home`

- The widget is a part of Electron main. It is not a widget of the host, and no plugin row makes it.

- The reason is the install. An install stops the host before the app restarts. A widget of the host goes away at that moment, and it does not show at all after a crash of the host.

- The operator sees a built-in widget: an item in the dock, and a small card. It is not in the list of the panel, and no MCP tool can read, move, or remove it.

- The coordinator of the project chose this on 2027-01-02. The operator can still change it.

## The states `update_notice.states`

| State | Item in the dock | Card | How it ends |
|---|---|---|---|
| checking | `…` | Checking for updates | The answer of the check |
| current | `✓` | Up to date, with the version. It opens by itself, with no focus. | OK, or 6 s |
| downloading | The percent | The version, and a progress bar | The end of the download |
| ready | The version, a jiggle, and a dot | Restart to update, and Later | A click on one of the two |
| installing | `…` | Preparing to restart | The restart of the app |
| failed | `!`, a jiggle, and a dot | The reason, Try again, and Later | A click on one of the two |

## The rules `update_notice.rules`

- Only a click on the update item of the menu bar starts it. The check that runs each 10 minutes does not make an item.

- A new version downloads with no question.

- The close button of the card and the Escape key close only the card. The item stays.

- Later removes the item. The menu bar keeps "Restart to Update", and a click on it opens the card again.

- Restart to update is the only question. The app asks again only when an agent task still runs.

- The right click menu of the item has only Open.

- A build with a mandatory update policy, and the app on Windows and Linux, keep the dialogs of before.

## A later notice `update_notice.reuse`

`WidgetDock.setNative()` takes a list of items, and each item has its own `open` function. A later notice of Electron main gives its own item there.
