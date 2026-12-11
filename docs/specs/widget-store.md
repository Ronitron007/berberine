# Widget store `widget_store`

The widget store lets a person search for premade widgets and install them in berberine. Status: proposed on 2026-12-11. The operator gave the direction below. No design and no plan exist yet. The work is in [issue #326](https://github.com/Ronitron007/deepWidgets/issues/326).

## Direction `widget_store.direction`

| Direction | Words of the operator, 2026-12-11 |
|---|---|
| A person can search for premade widgets and download them in a simple way. | "we need to give people a simple way to search and download premade widgets" |
| At first, only the operator publishes widgets. | "Initially the widgets will be things that will be only published by me" |
| Later, anyone can publish a widget. | "but eventually anyone" |
| The canvas ships through the store, not in the disk image of the app. | "the canvas package will also be something that will ship like that instead of being a part of the .dmg binary" |

## Effect on other specs `widget_store.effects`

- The spec `canvas` ships the canvas in the app as a seed widget (`canvas.ship`, decision of 2026-12-01). When the store ships, the direction above replaces that decision. Until then, `canvas.ship` stays as it is.
