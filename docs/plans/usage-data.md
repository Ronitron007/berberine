# Plan of the usage data `usage_data.plan`

This plan implements `docs/specs/usage-data.md`. Each unit is one PR. A fresh reviewer that did not write the code reviews each one. The operator gives the word for each merge and for each deploy.

## Units `usage_data.plan.units`

| Unit | Change | Check | A change that must make it fail |
|---|---|---|---|
| `usage_data.lines` | The function that makes the lines to send from the event files and the call files, with the list of permitted fields and the codes. The call trace also records the type of a `widget_call`. Nothing is sent. | Specs of `mcp` with records that hold private text in each field | An action name, the answer of `widget_describe`, an own slug, a custom agent name, a path, or a new unknown field is in a line. Two installs give the same code for one slug. |
| `usage_data.server` | The Worker and the table, with a local test server | Specs of the Worker with local D1 | An unknown field is stored. A batch that comes two times counts two times. An IP address is stored. A delete leaves a row. |
| `usage_data.sender` | The sender in the host, the setting, the switch and "Show what was sent" in Settings, the notice in Welcome and in the panel | A CLI host against the local server, then one smoke run after a yes of the operator | A send before the notice, or in the first 10 minutes. A send after the switch is off. The switch off with no delete request. A server that never answers delays the quit. |
| `usage_data.report` | `report.mjs --all` | `node --test tools/metrics/report.test.mjs` with the lines of three installs | One install counts for two. The install of the operator is in the numbers. |

The unit of the spec `failures` comes after these four:

| Unit | Change | Check | A change that must make it fail |
|---|---|---|---|
| `failures.record` | `recordFailure` in Electron main, the listeners of `failures.kinds`, the event `failed` in the contract, the sender, the server, and the report. `crashed` goes away. | Specs of Electron main with stubs, specs of `mcp` and of the server, and `tools/widgets-usage.mjs` with a killed Host | A message, a stack, or an own slug is in the file that leaves. A give-up gives no line. A window with no code of its own gives no line when its page dies. A timer that fails each second gives more than one line in an hour. |

## Order `usage_data.plan.order`

- `usage_data.lines` and `usage_data.server` can run at the same time. They share the list of permitted fields.

- `usage_data.sender` comes next. No release has it before the server runs and the privacy page is on the site.

- `failures.record` comes before the deploy of the Worker, because the server refuses an event that it does not know.

- The deploy of the Worker is a change of a live system. It needs a yes of the operator of its own.

## Deploy the server `usage_data.plan.deploy`

The server is live at `stats.berberine.app` since 2026-12-26, from the commit `fcb018cc`. That deploy used the Cloudflare connector in place of `wrangler`, and steps 1 to 6 passed. Step 7 needs `wrangler login`.

Each step changes the Cloudflare account of the operator. Do these steps only after the word of the operator, in the folder `berberine/usage-server`.

1. Make the database with `node_modules/.bin/wrangler d1 create berberine-usage`.

2. Put the ID that the command prints in `database_id` of `wrangler.jsonc`.

3. Make the table with `node_modules/.bin/wrangler d1 migrations apply berberine-usage --remote`.

4. Deploy the Worker with `node_modules/.bin/wrangler deploy --domain stats.berberine.app`.

5. Send one test line and delete it with the delete request. The database must have no row after it.

6. Send more than 60 requests in one minute. The server must answer 429.

7. Run `node tools/metrics/report.mjs --all`.

## Before the first release with it `usage_data.plan.release`

- The site has a page that lists each field of `usage_data.sent`, the time that the data stays, and how to delete it.

- The changelog says it in its first line.

- The operator sees one real batch from their own computer before the release.
