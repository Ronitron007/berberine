# Keep the source of each widget `source_copy`

**Agreed on 26 December 2026.** The operator asked for this work on that day. The code is in three open pull requests: [Ronitron007/berberine#599](https://github.com/Ronitron007/berberine/pull/599), [Ronitron007/berberine#600](https://github.com/Ronitron007/berberine/pull/600), and [Ronitron007/berberine#601](https://github.com/Ronitron007/berberine/pull/601). The plan is in [the plan](../plans/source-copy.md).

This spec is the first step of the pattern `one_version_one_switch` in [the architecture patterns](../explore/reviews/architecture-patterns.md). Each claim has a label: "ran", "read", or "inferred".

Two words have a special meaning here. The "source folder" is the folder in which an agent wrote a widget. The "bundle folder" is the folder in the profile in which the app keeps the built widget.

## Goal `source_copy.goal`

A widget never loses its source code. Reload works when the source folder is gone, and an agent can still change the widget. The code of a widget and its page always come from the same install.

## Today `source_copy.today`

- An install builds the source and keeps only the result. The bundle record has the path of the source folder, and no copy (read, `berberine/mcp/src/creation.ts`).

- On the Mac of the operator, 5 of 43 installed widgets have a source folder that is gone. One of them is `focus-timer`, which an agent wrote in a temporary folder (ran).

- Reload of such a widget fails with "the folder has no src/index.ts" (read).

- The built page is minified and has no source map. Thus nobody can get the source back from it (ran, on `focus-timer`).

- An install makes the new code live first and moves the link of the page later. When the host stops between the two steps, the new code runs with the old page (read).

- The other 38 source folders have 22 MB in all. The largest has 12 MB. None has a symbolic link (ran).

## Rules `source_copy.rules`

### Copy first, then check the copy `source_copy.snapshot`

- An install copies `src/` and `page/` one time, before the first check. Each check, the build, and the source hash read that copy. Thus the app keeps exactly what it checked.

- The copy leaves out each `node_modules` folder, as the checks do today.

- A symbolic link in `src/` becomes a normal file in the copy. A symbolic link in `page/` stays a link, because the check `page-files` must refuse it.

- When the copy fails, the install fails with the reason, and the installed version stays.

### Keep the copy with the bundle `source_copy.keep`

- The bundle folder gets the copy as the hidden folder `.source/`. The quarantine compares a hash of each file of the bundle that is not hidden. Thus a visible copy that comes after the install could lift the quarantine of a blocked widget (read, `packageHash` in `berberine/widgets/src/records.ts`).

- Each of the two bundle folders of a widget has its own copy. Thus a failed install does not change the copy of the version that runs.

- Remove deletes the copy with the bundle folder. The app never changes or deletes the source folder.

### Reload from the copy `source_copy.reload`

- Reload uses the source folder while it has `src/index.ts`. Otherwise it uses the copy.

- The bundle record keeps the path of the source folder. When the folder comes back, Reload uses it again.

- `widget_describe` tells the agent when the source folder is gone. It gives the path of the copy and the next step: copy it to a new folder, edit it there, and call `widget_install`. The next install deletes the copy, so an agent must not edit it in place.

- The error of a failed widget gives the same help.

- The panel shows the folder that Reload will use.

### Copy the installed widgets `source_copy.backfill`

- At each start, the app looks for installed widgets with no copy. When the source folder still exists, it makes the copy.

- The source can be newer than the code that runs. When the source hash of the install does not match, or the record has none, a file in the copy says so. The bundle record does not change, because its hash is part of the quarantine. `widget_describe` then passes that on.

- One widget that fails gives a warning in the host log. The other widgets go on, and the next start tries again.

- The app cannot bring back a source folder that is already gone.

### Code and page together `source_copy.page_match`

- The bundle record gets the name of the page build of its install, or the fact that it has no page.

- At a start, the app compares the page link with the record of the bundle that runs. When they differ and that build exists, it repairs the link.

- A record from before this change has no name. The app does not change its page link.

## Not in this spec `source_copy.out`

- A history of versions.

- Source folders that are already gone.

- One record as the only place that names the page. The page link stays, and the start repairs it.

- A live preview while an agent writes. It has its own investigation.
