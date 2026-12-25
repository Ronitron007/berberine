# Coding rules `coding_rules`

These are 11 rules for our own code: `berberine/`, `apps/desktop/src/berberine-*`, and `tools/`. They do not apply to DSH code. They come from the comparison of 24 December 2026 with well-kept public repositories, and from faults in our code.

Three words have a special meaning here. "The host" is the background process that runs all widgets. "Electron main" is the process that owns the windows. A "gate" is a check that a widget must pass at its install.

## Status `coding_rules.status`

- Each agent reads this file before it changes berberine code, and follows each rule whose "When" line fits. Rohan decided this on 25 December 2026, and `head.rules` in `CLAUDE.md` says it.

- The rules are not a condition for a merge.

- A finding needs a real case: this occurs, and then the user or the agent sees that. "It breaks a rule" is not a finding.

- Do the normal review for faults first. The rules do not replace it.

- In a trial on 8 old faults, the review with the rules found 1 in full and 3 in part. The review without the rules found 3 in full and 2 in part. It was one run for each side. Thus a red test on the real code stays the proof, as [the verification of the patterns](pattern-verification.md) says.

## The rules in one look `coding_rules.overview`

| Rule | In one line | Who checks |
|---|---|---|
| `one_contract_file` | Two sides that must agree on a fact import it from one file. | script, then reviewer |
| `gate_runs_the_real_rule` | A gate or a test stand-in calls the function of the product to decide. | reviewer |
| `platform_keeps_its_rule` | The runtime or a gate prevents a silent mistake of a widget author. Guide text is not enough. | plan review |
| `bad_item_fails_alone` | One bad item stops only its owner. | reviewer |
| `old_half_goes` | A change that replaces something also removes the old half. | reviewer |
| `apply_only_wires` | The start function of a plugin connects parts. Decisions live outside it. | script, then reviewer |
| `parse_at_the_door` | Data that somebody else can shape is checked where it enters. | script, then reviewer |
| `reason_survives` | A failure keeps its reason until the last reader. | reviewer |
| `one_door` | Places that do the same step call one function. | reviewer |
| `facts_live_with_the_member` | The facts about one member of a set are in the entry of that member. | script, then reviewer |
| `check_finds_its_own_work` | A check reads its subjects from the source, and something starts it. | script, then reviewer |

The faults under "In our code today" are of 25 December 2026, on main at `1dfec7af`. An agent opened each place again. Most are read and not run, and no user reported one of them.

The scripts are proposals. None of them exists yet, so today a reviewer does that part too.

## Design rules `coding_rules.design`

### `one_contract_file`

A name, a pattern, a limit, or a message shape that two processes or packages must agree on is written one time. Both sides import it.

- **When:** the change adds a second copy of such a fact, or edits one copy while another copy exists.

- **Do:** put the fact in a light file, which imports only zod, types, and other light files. Take the type from the schema. Remove the old copy in the same change. When packaging prevents the import, write one test that compares the two copies.

- **Wrong fix:** edit both copies with care. Make one shared "utils" package for everything.

- **Must pass:** two values that are equal by chance. A generated copy with a check against its source. A request check that runs on purpose in both processes, when the code of the check is shared.

- **In our code today:** the panel page has its own schema of the window data. The dock replaced the chip, and the page still reads `chipX` and `chipY` for Reset position (`berberine/shell/src/main-widget/schema.ts`). The loopback check is typed two times, and only the copy in Electron main refuses a port above 65535 (`berberine/mcp/src/index.ts`, `apps/desktop/src/berberine-mcp-port.ts`).

### `gate_runs_the_real_rule`

A gate, a stand-in, or a test fixture can replace the storage, the network, the clock, or a process. To decide yes or no, it calls the function of the product.

- **When:** the change adds or edits code that judges or runs something in place of the product. Also when it changes a product rule that a stand-in copies.

- **Do:** move the deciding function to a file that both sides import. Give it the storage, the clock, and the logger as arguments.

- **Wrong fix:** update the stand-in by hand. Add a test for the stand-in. Run the full host in the gate.

- **Must pass:** a stand-in with no decision in it, such as a memory store or a fixed clock. A condition that is stricter on purpose.

- **In our code today:** the install test has its own rules for a widget definition and its own commit of an action (`berberine/mcp/src/testrun-child.ts`, `berberine/widgets/src/index.ts`). Commits `57286272` and `2d7722f8` changed only the test, to bring it back in line.

### `platform_keeps_its_rule`

A mistake of a widget author can lose, hide, or falsify data with no error. In that case, the runtime or a gate prevents the mistake.

- **When:** the change gives the widget author a new duty, or trusts a value from a widget, and a missed duty is silent.

- **Do:** use the first of these that works. The runtime does it. The value that the author gets makes the mistake impossible, for example a copy. A gate refuses the mistake and names the place.

- **Wrong fix:** add a sentence to the guide. Repair only the one widget that broke.

- **Must pass:** guide text on layout, wording, or colour. A duty that already gives an error. A limit that Rohan accepted in a spec.

- **In our code today:** the page ignores new Slot values when `valuesRev` did not grow, and an action of the author must raise it by hand (`berberine/shell/src/slot/ports.ts`). A query gets the live stored object, so a plain `sort()` changes the data of all readers (`berberine/widgets/src/index.ts`). A failed write shows nothing, unless the author shows it (`berberine/widget-kit/src/index.tsx`).

### `bad_item_fails_alone`

One item that cannot be read stops only its owner. An optional extra never stops the main result.

- **When:** the change loads, starts, or lists several independent items, or adds an extra to an answer that is useful without it.

- **Do:** catch the failure at the one item, inside the loop. Give the item back with its id and the reason. For an extra, return the main result and say that the extra is missing.

- **Wrong fix:** one catch around the full set. A skip with no mark. A schema that accepts everything.

- **Must pass:** items that form one unit, such as a migration step. A required single input.

- **In our code today:** one bad stored record stops the storage of all widgets at each start (`berberine/widgets/src/index.ts`). One settings file that cannot be read removes all ten chat apps from the Connect list (`berberine/widget-main/src/connect/actions.ts`).

### `old_half_goes`

A change that replaces a decision also removes the old code, setting, stored file, and check of that decision.

- **When:** the change sets a new default, moves a duty to another process, or replaces a feature.

- **Do:** list the names of the old way and search for each one. Delete or update each hit in the same PR. When a hit is outside your task, stop and report it. When installed users still need the old way, name the condition for its removal.

- **Wrong fix:** keep the old path behind a switch, just in case. Leave a check script that expects the old answer.

- **Must pass:** DSH code that the trim turns off. Code that reads data which users can still have. Two paths that both have users today.

- **In our code today:** commit `99958a59` turned two switches on by default and changed no check in `tools/`. `tools/widgets-kit-matching.mjs` still expects the old answer. Tokens are void at each start, and the token file, its schema, and its write queue stayed (`berberine/mcp/src/index.ts`).

## Code rules `coding_rules.code`

### `apply_only_wires`

The start function of a plugin, `apply()`, creates parts and connects them. A new decision goes into a function outside it.

- **When:** the change adds a function of more than ten lines in `apply()` or in another long function that builds a service.

- **Do:** write the part as a function at file level. Give it its stores, clock, and logger by name, as `connectActions(deps)` in `berberine/widget-main/src/connect/actions.ts` does.

- **Wrong fix:** cut `apply()` into pieces that all take the full Cordis context. Split the full `apply()` in a feature PR.

- **Must pass:** the registration of routes, tools, and timers. A short callback that only calls a part. A small repair in an old inner function.

- **In our code today:** `apply()` in `berberine/widgets/src/index.ts` has 972 lines and 32 inner functions of more than ten lines. The install test cannot call its commit of an action, and thus has its own version.

### `parse_at_the_door`

Data that somebody else can shape is checked where it enters. A declared type is not a check.

- **When:** the change uses or stores data that a widget, an agent, another app, another process, or a person with an editor can shape.

- **Do:** keep the value as `unknown`. Run a schema or a small check, and take the type from the check. Before a value from widget code goes to the storage, check that it has a JSON form.

- **Wrong fix:** `JSON.parse(text) as Report`, also inside a try. Replace a settings file that does not parse with defaults.

- **Must pass:** a cast to `unknown`. A cast to a shape whose fields are all `unknown`, with a test on each used field.

- **In our code today:** the report of the install test comes over the same output that the widget prints to, and nothing checks it (`berberine/mcp/src/test-gate.ts`). A new state is refused only when it is a Promise, so a function or an empty value goes to the storage (`berberine/widgets/src/index.ts`).

### `reason_survives`

A failure that leaves a process, or reaches a person or an agent, has its own code for each different reaction. Each reader passes it on or shows it.

- **When:** the change returns a failure to an agent, a page, or another process, or reads such an answer.

- **Do:** list what the last reader can do: send again, check first, change the input, or wait. Give each reaction its own code. Handle the failed side at the place that reads the answer.

- **Wrong fix:** one general code with a better sentence. A test on the words of a message. A refusal that leaves as a success.

- **Must pass:** several causes with one code, when the reaction is the same. A failed refresh in the background, while the old data stays.

- **In our code today:** a call that was never sent and a call with no reply give the same code, `bad-answer`. Thus the agent does not know if it can send again (`berberine/mcp/src/adapter.ts`). The setup page has no branch for a failed first query (`berberine/shell/src/setup/wizard.tsx`).

### `one_door`

When several places do the same step, a new check or repair of that step goes into one function that all of them call.

- **When:** the goal is a check or a repair, and a search finds the same step in another place. Also when a new tool takes an input that a neighbour already checks.

- **Do:** search for the step and not for the words of the bug. Put the step and its check in one function. A fact that differs for each caller goes in as an argument.

- **Wrong fix:** paste the check into each place. Repair one place and put the others on a list of exceptions.

- **Must pass:** two steps that look alike and have different duties. A place that differs because a spec says so.

- **In our code today:** `widget_await` refuses a slug with no live widget. `widget_changes` with a cursor does not, so a wrong slug looks like "no change" (`berberine/mcp/src/index.ts`).

### `facts_live_with_the_member`

Each member of a fixed set has its facts in one typed entry. Shared code reads the entry and does not ask which member it has.

- **When:** the change adds a chat app, a tool, a mode, or an error code. Also when it adds a condition or a text about one member outside the entry of that member.

- **Do:** add a required field to the entry type, and fill it for each member. Thus a forgotten member fails the type check.

- **Wrong fix:** one more branch for the new id. A second table with plain strings as keys.

- **Must pass:** the id in the file of that member. A test that names one member. A choice of a page, such as which two apps come first.

- **In our code today:** when the command of Claude Code is missing, the setup page tells the user to install the Codex command (`berberine/shell/src/setup/connect-step.tsx`). A second table of app names lacks six apps (`berberine/mcp/src/watch-tracker.ts`).

### `check_finds_its_own_work`

A check that claims to cover all of something reads its subjects from the source. Something other than a plan starts it or names it.

- **When:** the change adds a check script, or adds a part, a tool, or a folder that such a check must cover.

- **Do:** read the folder, the exported table, or the build output. Keep the exceptions on a short list with a reason, and fail when an exception is out of date. Write a check with no host as a test beside the code. Name each other script in `head.checks` of `CLAUDE.md`.

- **Wrong fix:** add the missing names to a typed list. Run each check on each PR.

- **Must pass:** an example of one special case. A list that is itself the contract.

- **In our code today:** `tools/kit-parts.mjs` says that it covers each component, and its typed list misses 17 parts, among them Card, Input, and Select. No code and no line of `CLAUDE.md` names `tools/widgets-kit-matching.mjs`, and it failed for days before anybody saw it.

## Relation to the other files `coding_rules.related`

- [The architecture patterns](architecture-patterns.md) say which shapes of the design to change one time. These rules say what each new change must keep.

- [The verification of the patterns](pattern-verification.md) says who runs a check, and when.

- The engineering rulebook of Rohan has ten other rules, for races, late results, stops, and tests. It is a draft and is not in this repository. The rules here do not repeat it.
