# Skin materials `materials`

This spec makes a skin more than a set of colours. A skin can change the surface, the corners, the spacing, and the type of each part, and no part changes. The operator asked for this on 2026-12-30 (`materials.asked`). This spec extends `docs/specs/skins.md` (`skins`). That spec keeps the switch of the app, the header, the dock, and the stale pages.

## Terms `materials.terms`

| Term | Meaning |
|---|---|
| part | A component of `berberine/shell/src/ui/` |
| material | What a surface is made of, such as `raised` or `well`. A part names it with one class, such as `brne-raised`. |
| state | The moment of a surface: `rest`, `hover`, `pressed`, or `chosen` |
| tone | The colour family of a surface, such as `accent` or `danger`. A part names it with one class, such as `brne-tone-danger`. |
| colour role | A colour with a job, such as `card`, `line`, or `shade` |
| recipe | The values that a skin gives to one material in one state |
| layer | One of the four pieces of a skin that a person can mix: `colours`, `surface`, `shape`, and `type` |
| skin | One data file with a name, a title, and one or more layers |
| base look | The look of berberine today. A layer that a skin leaves out keeps the base look. |

## What the operator asked `materials.asked`

- Scope the skins work, which was half-baked, and build a first version.

- Show it in Storybook, or in something that fits better, with a control that changes the skin.

- Record the pitfalls.

- Study the level at which a skin works. The operator gave two examples. In the first one, a skin changes a component through its classes. In the second one, a skin brings its own component, and a fixed set of props is the contract. A better idea is welcome when it gives more customisation, more composition, and more uniformity.

## The decision `materials.level`

A skin works on **materials**, one level under the component.

- A part says what each of its surfaces is: its material, its tone, and its state.

- A skin says how each material looks.

- Thus a new part costs a skin nothing, and a new skin costs a part nothing.

The study built the same six parts at five levels and gave each level the same four looks. `docs/explore/skins/levels.md` has the pictures, the measured costs, and the outside systems.

| Level | Why it is not the main level |
|---|---|
| Colours only, as today | It cannot change a shadow, a line, or a corner. Each skin is the same kit in another paint. |
| Classes for each component, the first example of the operator | The cost is skins times pieces. shadcn does this. Each of its eight styles is about 1,840 lines, and a new part needs an edit in all eight. |
| A component for each skin, the second example of the operator | Each skin must write the keyboard, the focus, and the screen reader support again. It is code, so a person cannot share it safely, and each page needs a new build. |
| **Materials** | Chosen. |

The two examples keep a place:

- The fixed contract of the second example is right. This spec moves it from each component down to ten materials.

- A class that an agent puts on a part still wins over the skin, as in the first example.

This decision changes one line of `design.tokens`. That spec says that each part keeps its look in its own file, as Tailwind classes. From now on, a part keeps its layout, its size, and its text style there. Its surface comes from the material.

## Materials `materials.list`

| Material | Class | What it is | States | Tone |
|---|---|---|---|---|
| `plate` | `brne-plate` | A box that groups things, such as a Card | `rest` | no |
| `overlay` | `brne-overlay` | A box that floats over the page: Popover, Dialog, Tooltip, the list of a Select | `rest` | no |
| `raised` | `brne-raised` | A control that a person presses, such as a Button or a Toggle | `rest`, `hover`, `pressed`, `chosen` | yes |
| `flat` | `brne-flat` | A control with no body at rest: a ghost Button, a row of a list, an item of a menu | `rest`, `hover`, `chosen` | no |
| `well` | `brne-well` | A place that takes a value: Input, Textarea, Select | `rest` | no |
| `track` | `brne-track` | A groove that holds something: the Switch, the Checkbox, the Slider, the bar of the Tabs | `rest`, `chosen` | no |
| `choice` | `brne-choice` | An item in a track, such as one tab | `rest`, `hover`, `chosen` | no |
| `thumb` | `brne-thumb` | A thing that slides in a track | `rest`, `chosen` | no |
| `meter` | `brne-meter` | The filled part of a track | `rest` | no |
| `note` | `brne-note` | A label or a message with a tone: Badge, Alert, a chip | `rest`, `hover`, `chosen` | yes |

- The state comes from the attributes that the part has already, such as `aria-pressed`, `data-state`, and `data-highlighted`. One table in the contract file lists the selectors. No part writes a class for a state.

- `hover` and `pressed` apply only to an element that a person can press. A `raised` box with no action shows no hover.

- One element has one material. An agent can put a material on a box of its own. The box then follows each skin.

- A child of a material does not set the colour of its text. A skin can give a chosen row another ink, and the child must follow it. The grey text follows too, because the material sets it for its children.

## Tones `materials.tones`

The tones are `neutral`, `quiet`, `accent`, `danger`, `error`, `success`, `warning`, `info`, and `clear`. A tone gives nine colours to the recipe: `fill`, `hover`, `pressed`, `ink`, `muted`, `line`, `shine`, `shade`, and `mark`. The colour `muted` is the grey text on the tone. On a strong fill it is the same as `ink`. The colour `mark` is the tone as text or as a line on a Card. Each one points at a colour role. berberine owns the tones. The contract also refuses a skin that hides the tone of a control or of a message at rest, under the pointer, or during a press. Thus a skin cannot make a danger Button look safe.

A tone does not pass to a child. A `raised` Button in a `danger` box is `neutral`, unless it names a tone.

## A skin `materials.skin`

A skin is one JSON file in `berberine/shell/src/skin/skins/`. It has a `version`, a `name`, a `title`, and one or more of the four layers.

| Layer | What it holds |
|---|---|
| `colours` | One value for each colour role, for `light` and for `dark` |
| `surface` | One recipe for each material, with the states that differ from `rest` |
| `shape` | The corner sizes `xs` to `xl`, the corner of a panel, the corner of a thumb, and the density of the spacing |
| `type` | The font of text, of a title, and of code, the weight of strong text, and the letter case of a control |

- A person can mix layers: the colours of one skin with the surface of another.

- A recipe has these properties and no other: `fill`, `sheen`, `ink`, `line`, `lineWidth`, `lineStyle`, `lineSides`, `shadow`, `blur`, and `shift`.

- A recipe names colours only by role or by tone, such as `tone.fill` or `shade/40`. It holds no colour value. Thus each surface works with each palette.

- The file holds data: names, numbers, and hex colours. It holds no CSS, no selector, and no address. Each number has a limit.

- A material that a skin leaves out comes from the base look. A skin that names a material gives each of its states, and a chosen state must change something.

- A `well` and a `track` always have a line of 1 point or more, because an error shows on it.

- Only the look at `rest` sets the width of the line. Thus a control keeps its size in each state.

- Text is never see-through. The fill of a `plate` or of an `overlay` can be glass, such as `popover/60`, but it names a full colour. With less transparency, the box, the `well`, and the `track` take that full colour.

- The pointer changes only the ink of a `choice`, because its label can be apart from its body.

## What a skin cannot change `materials.fixed`

- The behaviour, the structure, and the order of the content.

- The focus mark. A skin gives its colour, and the colour must pass the contrast check.

- The mark of an error, and the looks for forced colours, for more contrast, and for less transparency. They win over each skin and over each class of a page.

- The meaning of a tone, the size of a hit area, and the look of a disabled control.

- The replacement of a component. If a look needs another structure, such as folder tabs, berberine adds a form of its own, and a skin picks it by name. No look of this version needs one.

## How it runs `materials.compile`

```mermaid
flowchart LR
  A[skin file, JSON] -->|check| B[contract]
  B --> C[compile]
  C --> D[one style sheet]
  D --> E[each page: layer brne-skin]
  F[parts: material, tone, state] --> E
```

- One file, `contract.ts`, holds the materials, the states, the tones, the colour roles, and the schema. The types come from it.

- `compile.ts` turns a skin into CSS. It is a pure function. The build, a test, Storybook, and later the app call the same function.

- The rules go into the cascade layer `brne-skin`, between the components and the utilities. The base look is in its first part, the active skin is in the second, and the fixed looks are in the last.

- The page picks a skin with four attributes on `<html>`: `data-skin-colours`, `data-skin-surface`, `data-skin-shape`, and `data-skin-type`. The mode, light or dark, stays with `prefers-color-scheme`.

- A built page has the layer and the base look too. Thus the app can serve the sheet of a later skin, and the page changes with no new build. The sheet goes to the start of `<head>`, before the sheet of the page, so that it sets the order of the layers.

- A page from before this version has no base look, and only four of the class names. The app must serve it the base look and a map of these four names, before the skin. The proof with the page of Feature requests did this in its test server. No code in the repository does it yet.

## The base look stays `materials.base`

- The default look must not change. A pixel check compares each story, in both modes, at rest, under the pointer, and pressed, with the commit before this work.

- Each difference that stays is on purpose, and `materials.changed` lists it.

## What changed in the default look `materials.changed`

The pixel check compared 323 stories in both modes with the commit before this work. About 140 of the 1,300 pictures in each mode differ. Each difference is one of these. In each case a part had a look of its own, and now it has the look of its material.

| Part | Before | Now |
|---|---|---|
| Toggle, the head of a Collapsible, the buttons of an ImageUpload | A press kept the look of the pointer | A press goes down, as in a Button |
| Tabs | A tab that is not chosen had the full text colour | It has the grey text of a SegmentedControl |
| A row of a List | The fill became paler during a press | The row keeps its fill during a press |
| Stage | The icon buttons were grey | They have the text colour, as each other Button |
| Checkbox | The filled box was flat | The filled box has the inner shade of a groove |
| Badge that is a link | The accent and the error fill became paler under the pointer | They keep their fill |
| Button and SegmentedControl that are off | A press or the pointer still changed them | Nothing changes |

## Checks `materials.checks`

| Check | It fails when |
|---|---|
| The contract spec of the shell | A skin file breaks the schema, a skin gives no value for a role, or a generated file in git is old |
| The contrast spec of the shell | A colour pair of a skin is under its limit, or the text of a material is, in one of its states, tones, or modes. It also fails when a person cannot see a field, a thumb, or the active row of a popup, or cannot tell apart two series of a chart, two state dots, or the main Button and the danger Button |
| `tools/brand-classes.mjs` | A part draws a surface of its own in place of a material |
| `tools/skin-served.mjs` | A page that was built before a skin existed does not wear it, or one layer changes another one |
| `berberine/storybook/check.mjs` with a skin | A story has an error, is wider than 320 points, or loses its focus mark in that skin |

## What this level cannot do `materials.limits`

- Parts of one material change together. A skin cannot give Tabs only a line at the bottom and keep the box of a Checkbox, because both are a `track`. It cannot give an Alert a bar at its side and keep a Badge as it is, because both are a `note`.

- Parts share the corner sizes. A Button as round as a pill gives a Textarea round corners too.

- A `well` has no look for the pointer or for a dragged file. An ImageUpload draws these looks by itself.

- A skin cannot change a size or a structure.

A new material, or a form that a skin picks by name, is the way out of each limit. Add one only when a real skin needs it.

## Not in this version `materials.later`

- Marks, such as brackets around the word of a Button. `skins.levels.next` tells why they are the next step.

- The switch in the app. The key `skin.name` of `skins.foresight` is free for it. The app must serve the sheet to each widget page, and the header and the dock must read the same values.

- A skin from another person: the import, the message for each refused value, and the preview. The contract checks the form of a skin, not its colours. It takes a palette in which the danger colour is the accent colour, or in which the focus mark has the colour of the Card. It also takes many inner shadows that lie over each other. Thus the import must also run the contrast check, and refuse a danger colour that looks like the accent.

- The base look and the four old names for a page from before this version.

- A line in the guide for agents that names the materials.

- The colours of the base look stay in `skins.tokens.json`, because Electron main reads them.
