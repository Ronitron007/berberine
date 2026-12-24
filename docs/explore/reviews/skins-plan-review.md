# Review of the plan for skins against the discussion of 14 December `skins_review`

15 December 2026

This review reads the plan `docs/plans/skins.md` as [Ronitron007/berberine#398](https://github.com/Ronitron007/berberine/pull/398) added it, at commit `313ec220d3`. It compares the plan with the discussion of 14 December 2026 between the operator and a chat session. The operator asked for the review, and for the context of that discussion next to the plan.

The review changes no code and no other file. PR #398 was in `main` before the review started, so the review branches from `main`.

Each point has a label. "Ran" means that a script proved it. "Read" means that a file or a comment states it. "Inferred" means that no run proved it. "Judgement" means a view of this review that the operator has not decided.

## Verdict `skins_review.verdict`

| Question | Answer |
|---|---|
| Does the plan contradict a decision of the operator? | No. |
| Must a part of the plan change before its unit starts? | Yes, one part: `skins.guide_text` adds text to a guide that has room for 76 characters (`skins_review.guide`). |
| Does a line of the plan need a decision of the operator? | Yes, one line: no release build between `skins.build_source` and `skins.setting`, while the first public release is in preparation (`skins_review.release`). |
| Does later work need a note in the task files? | Yes, six notes, so that the work of 14 December lands inside skins and not beside it (`skins_review.carry`). |
| Does the plan settle an open call of the operator? | No. It touches three and leaves each one open (`skins_review.open`). |

The plan builds the work that the operator named "skins". The units need no new design.

## The discussion `skins_review.context`

The chat session wrote these documents on 14 December. They are Claude Docs of the operator, not files of this repository.

| Document | Content |
|---|---|
| [Design system plan](https://claude.ai/artifact/C6x4BmjYtC7e8ULGtfLZVr) | A kit of glance parts with one tone list, rules for agents in a new guide mode, and an install answer with warnings and a picture. The comments of the operator are on this document. |
| [Look-and-feel review](https://claude.ai/artifact/KnFLKXRa6A8GsYNxymTGf8) | Nine fixes for the look. Fix 1 is one surface for each widget in light and dark. |
| [Hero widgets](https://claude.ai/artifact/6TsdkmP5tpsAV9McSED7KX) | Which widgets ship in the app, and a version for each seed widget |
| [Updater check](https://claude.ai/artifact/FzdVSbd63GJtS7kNeMUNYe) | The update feed works, and no release is in it yet. |
| [Code gap review](https://claude.ai/artifact/4ubH2otdnCTjjTW7CKaJLJ) | The gaps of the repository, with the open permission layer |

### What the operator said `skins_review.context.operator`

These are the words of the operator. Each one is a comment of 14 December on the design system plan, if no other place is given.

| On | Words of the operator |
|---|---|
| The product | It is "a github but for personal software": a person pushes apps or their data, and shares them. (From the notes of a call, not a quote that this review read.) |
| The UI SDK, which standardises behaviour and not the look | "it is indeed a behavior library but this is what I wanted. standardisation. now at least some components are standardised in some way....this is indeed the plan. there is other ongoing work related to 'skins'...that is what we call them..." |
| The parts that read raw Tailwind palette classes, such as `components/alert.tsx` | "this needs work. super important to figure out how to standardise it." |
| The kit parts for agents | "this is important. and the more important part is to figure out how does a model actually end up using these prexisting things instead of creating stuff on its own... some sort of autocomplete and semantic suggestion giver" |
| The rule "A widget does one thing" | "no. for now. widget is what user wants it to be...the goal is to let user create whatever they want to while still trying hard to make it look good." |
| The rule "Lead with one Hero or one chart" | "I think a more open ended framework and layout philosophy would be better. this is nice but then it introduces a kind of homogenisation that will work against us." |
| The missing glance parts | "this is the part which especially needs a deeper work on how the design language should work with this." |
| The OpenUI program as the uniform layer | The operator asks how many interactions of the installed widgets run through OpenUI, and how the others work. No answer exists yet. |
| The release | The notarization is done. The first public release and a demo video are in preparation. (From the notes of the chat, 14 December.) |

### What the chat session proposed `skins_review.context.proposed`

The operator has not decided these points. Each one is a Judgement of the chat session.

- The look is the skins work. The kit sits on top of skins. The tones of the kit are skin tokens, not a second set of tokens. The chat session gave this answer on the comment of the operator about skins, and the operator did not object.

- The type scale, the spacing scale, and the motion stay the same in each skin, as `skins.tokens` says.

- A check for the page of an agent uses the colour scan of skins. It warns first, and it refuses nothing.

- The install answer gives a picture of the widget in the light skin and in the dark skin.

- The guide of the mode `library` is at its limit. Thus the design rules go in a new mode of `widget_guide`, and the guide gets shorter, not longer.

- The demo video comes after the fixes of the look and after the hero widgets, on the release build.

## What fits `skins_review.fits`

| Point of the discussion | The plan | Label |
|---|---|---|
| The look is the skins work, and the UI SDK stays the standard of behaviour | No unit changes `@ui-sdk`. `tools/ui-sdk-load.mjs` must pass in `skins.build_source` (line 37). | Read |
| The parts with raw palette classes need one standard | `skins.clean_parts` moves the two Alerts, the Badge, the Switch, the Slider, the Dialog, and the Button to skin tokens. The scan covers `src/components`. One mutant is `bg-blue-50` in `components/alert.tsx` (line 38). | Read |
| One surface for each widget, in light and dark, which follows the system | `skins.main_pages` gives the page of the header, the menu, and the tips a light block and a dark block from the skin source. The fill of a widget window and of the panel is the card colour of the active skin, and Electron main sets it again when `nativeTheme` changes (line 39). | Read |
| One source for the token values, with no copy by hand | The skin source, two outputs in git, and a spec that fails on a hand edit (lines 9 to 13) | Read |
| A widget is what the user wants it to be | The plan adds no gate for the page of an agent (`skins.agents`, `docs/specs/skins.md:245`). | Read |
| A person gives a skin to another person | The skin source is in the Design Tokens format, the candidate for that file (line 31). | Read |
| A seed widget that the operator removed stays removed | It is a mutant of `skins.stale_pages` (line 41). | Read |

The design system plan has a step "Tokens" that fixes `components/alert.tsx` and widens `tools/brand-classes.mjs` to `src/components`. `skins.clean_parts` does both. Thus that step leaves the design system plan.

## The guide has no room `skins_review.guide`

**What.** `skins.guide_text` says: "the guide of the mode `library` names the skin tokens and the class of the error text" (line 42). The row names no line that goes out of the guide.

| Fact | Label |
|---|---|
| The guide has 7,924 characters. The text in `berberine/mcp/src/library-guide.ts` has 7,602, and `ALLOWED_TEXT` of `page-gate.ts` puts 337 in place of a mark of 15. | Ran, a count with Python. The review did not build the package. |
| The limit is 8,000. `tools/widgets-mcp.mjs:393` and `tools/widgets-create.mjs:837` fail above it. | Read |
| 76 characters are free. | Ran |
| The page template gives an agent no token name. `page/styles.css` imports `@berberine/shell/page.css` and holds only the block `brne-core`. | Read |

**A problem for.** The unit: the names of the skin tokens do not fit in 76 characters, so the unit must cut guide text that its row does not name, and both tools check the parts of the guide. The design work: the rules for agents need the same room. The goal of the operator: a line of guide text is the weakest way to make a model use what exists (`skins_review.context.operator`).

**Where this comes from.** The count above, and the design system plan of 14 December, which found the same limit.

**In place of it.** (Judgement)

- Keep the second half of the unit as it is: the example child of the template uses the skin tokens and the class of the error text, and `tools/brand-classes.mjs` scans the page files of the template. An agent copies the example.

- Give the guide one short line that fits the room. It tells the agent to use the parts and the skin tokens, and it says where the names are.

- Put the names where a tool can return them: a mode of `widget_guide`, or a comment in the template files. Decide the place one time, with the design rules for agents, so that one place holds both.

- Write the budget of characters in the task file of the unit, with each line that goes out.

## The release order `skins_review.release`

**What.** `skins.plan.order` says: "The plan accepts this state on `main`. No release build starts between `skins.build_source` and `skins.setting`." (line 63). Between those two units are `skins.clean_parts` and `skins.main_pages`. Thus four units merge one after the other, and each smoke run of each unit waits for a ticket of the smoke queue.

**A problem for.** The first public release and the demo video. In that window a Mac with the dark appearance shows some surfaces dark and the others light. A release build from that state is the first build that a new person sees.

**Where this comes from.** The line of the plan (Read). The state of the release (the notes of the chat, 14 December). The advice of the chat session to record the demo on the release build, after the fixes of the look (Judgement of the chat session).

**In place of it.** The operator decides the order one time, and the plan records it. These are the three ways:

| Way | Result | Cost |
|---|---|---|
| The release comes first, before `skins.build_source` merges | The first release has the cream skin and no dark mode. | The demo shows a look that the operator decided to replace on 2026-12-12. |
| The release comes after `skins.setting` | The first release and the demo have the white skin and the dark mode. | The release waits for four units in series. |
| `skins.build_source` also sets `nativeTheme.themeSource` to `light`, and `skins.setting` takes that line out | `main` never shows the mixed state. A release build can start at each point. | One more line and one more check in two units. Not run. The check of `skins.build_source` on `sample` needs a way to ask for the dark skin. |

The second way fits "the demo after the fixes of the look" best (Judgement). The third way takes the stop of release builds out of the plan (Judgement, not run).

## Notes for the task files `skins_review.carry`

No note changes a unit of the plan. Each note keeps later work inside skins.

### Tones are names for skin tokens `skins_review.carry.tones`

- The design system plan has one tone list: `neutral`, `accent`, `positive`, `warning`, `negative`, `info`. The groups States and Accent of `skins.tokens` hold a token for each one: `negative` is error, `positive` is success, and `neutral` is idle (`docs/specs/skins.md:106`, Read for the tokens, Judgement for the match). Thus a tone is a name in the kit that reads a skin token. The kit gets no colour value of its own.

- One gap: only error has a token for text on a page or a card (`docs/specs/skins.md:106`). A number in a tone on a card needs that token for success, warning, and info also (Inferred). Hive on white gives 1.59:1 (`docs/specs/skins.md:149`), so the text of a warning cannot be the accent yellow.

- The unit that needs these tokens adds them to the skin source, with a pair for each skin in `contrast.spec.mjs`. That is a change of one file and one spec, as `skins.plan.values` says.

### The scales that stay the same in each skin `skins_review.carry.scales`

- `skins.tokens` says: "The skins of this spec set only colours and depth." (`docs/specs/skins.md:110`). `skins.later` names the radius, the fonts, and the spacing as later parts of a skin (`docs/specs/skins.md:303`).

- The design system plan wants one type scale and one spacing scale. If a second file and a second script write them, the repository has two token sets. The operator asked for one standard (`skins_review.context.operator`).

- The plan says that the script writes "the colour properties of `berberine-tokens.css`" (line 11). The task file of `skins.build_source` should ask for a script that writes each group of the source file, not only colours. Then a scale goes in the same file later, outside the two skin maps (Judgement, not run).

### One colour scan, also for a warning at install `skins_review.carry.scan`

- Three units change `tools/brand-classes.mjs` (line 61). The design system plan wants the same scan for the page of an agent, as a warning in the install answer.

- Whether that warning comes is an open call (`skins_review.open`). The scan can be ready for both answers at no cost: one function that takes a list of files and returns the findings, and the tool that calls it and sets the exit code (Judgement).

### One way to draw a widget in each skin `skins_review.carry.picture`

- `DSH_SMOKE_SKIN=1` saves a screenshot of each surface in each skin, and it compares the two images of `widget_screenshot` (lines 40 and 71).

- The design system plan wants a picture in both skins in the install answer. The code that draws a widget in a named skin should be one function of Electron main, not lines inside the smoke check (Judgement).

### The seed record `skins_review.carry.seeds`

- Today `berberine/mcp/src/seed.ts` keeps the record `{ "seeded": [slugs] }`, and it skips each slug in the record (`seed.ts:69`, Read). `skins.stale_pages` changes that: "The seed install installs a stale seed page again" (line 41).

- The hero widgets document proposes a version for each seed in the same record, and a rule for a seed that the user or an agent changed. Both changes touch one file of 86 lines and one record.

- The task file of `skins.stale_pages` should leave the form of the record as it is. The shell hash is in the folder of the slug (`skins.old_pages`), so the stale check needs no new field in the record (Inferred).

- The task file should also say what happens when the source of an installed seed slug is not the seed folder. A new install from the seed folder would replace the work of the user (Inferred, not run). Reload builds a page again "from the source folder of the widget" (`docs/specs/skins.md:231`). The seed install should do the same for such a slug (Judgement).

### An agent and the skin setting `skins_review.carry.setting`

- The operator decided on 2026-12-12: "In this version, an agent cannot change the skin setting" (`docs/specs/skins.md:29`). The plan adds the action `setSkin` of `main` (line 40).

- `docs/specs/grants.md:422` says that agent code can call the actions of `main` (`gap.main_actions`). Thus the decision holds for the tools, and it does not hold against agent code in the host, as each other rule today (Read, Inferred).

- The task file of `skins.setting` should name a check that the tool `widget_call` cannot reach `setSkin` (not checked by this review). `standing.permission_gaps` should get a line for `setSkin`, and for `reload` with the mode `library` off.

## Open calls that the plan touches `skins_review.open`

The operator has decided none of these. The plan decides none of them.

| Open call | Where the plan touches it | State |
|---|---|---|
| Does the design become a rule that a gate checks? | The plan scans the shell, `widget-kit`, the pages of Electron main, and the template. It does not scan the page of an agent. This follows `design.agents` (`docs/specs/design.md:37`), `docs/specs/ui-sdk.md:29`, `docs/specs/component-reuse.md:23`, and `skins.agents`. | Open. The chat session proposed a warning first. The comments of the operator on 14 December ask for an open framework. |
| The brand: `docs/brand/README.md` says no gradients and no rounded shapes (lines 103 and 106). `docs/specs/design.md` has frosted glass and a soft depth. | The docs PR of `skins.setting` changes only the light base in `docs/brand/README.md` (line 40). The white skin is a decision of 2026-12-12. `skins.later` keeps the window material of the dark skin for later. | Open for the rest of the brand file |
| Programs first, before pages | `skins.guide_text` speaks only to the author of a page. A program on the shared page gets both skins with no work (`skins.surfaces`). | Open |

## Left out `skins_review.left_out`

- The section "Appearance" is the first section of Settings (line 40). The look-and-feel review proposed a less visible place. The spec lists the setting as a point that the operator can change. This is taste, not a contradiction.

- The values of the light skin and the red of the dark skin. `skins.open.values` gives them to the operator, on screenshots. The look-and-feel review found that the first chart colour, Hive, is weak on white. That belongs to the same judgement.

- The choice of Style Dictionary `5.8.0`. The discussion has nothing on the tool.

## What this review did not read `skins_review.limits`

- The review read the plan, the spec `skins`, the lines of the other specs that it cites, `seed.ts`, `library-guide.ts`, and the template sheet. It read no other code.

- The review ran no build, no spec, and no smoke run. The count of the guide is a count of the source text.

- The words of the call of 14 December come from the notes of the chat, not from a record of the call.
