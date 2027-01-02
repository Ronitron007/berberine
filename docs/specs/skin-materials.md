# Skin materials `materials`

This spec makes a skin more than a set of colours. A skin can change the surface, the corners, the spacing, and the type of each part, and no part changes. The operator asked for this on 2026-12-30 (`materials.asked`). This spec extends `docs/specs/skins.md` (`skins`). That spec keeps the switch of the app, the header, the dock, and the stale pages.

## Terms `materials.terms`

| Term | Meaning |
|---|---|
| part | A component of `berberine/shell/src/ui/` |
| material | What a surface is made of, such as `raised` or `well`. A part names it with one class, such as `brne-raised`. |
| state | The moment of a surface: `rest`, `hover`, `pressed`, `chosen`, or `scrolled` |
| tone | The colour family of a surface, such as `accent` or `danger`. A part names it with one class, such as `brne-tone-danger`. |
| colour role | A colour with a job, such as `card`, `line`, or `shade` |
| recipe | The values that a skin gives to one material in one state |
| layer | One of the four pieces of a skin that a person can mix: `colours`, `surface`, `shape`, and `type` |
| skin | One data file with a name, a title, and one or more layers |
| base look | The look of berberine before Plain. A layer that a skin leaves out keeps the base look. The app wears Plain (`skins.default`). |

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

- The fixed contract of the second example is right. This spec moves it from each component down to a short list of materials.

- A class that an agent puts on a part still wins over the skin, as in the first example.

This decision changes one line of `design.tokens`. That spec says that each part keeps its look in its own file, as Tailwind classes. From now on, a part keeps its layout, its default size, and its text style there. Its surface comes from the material, and a skin can give another size (`materials.sizes`).

## Materials `materials.list`

| Material | Class | What it is | States | Tone |
|---|---|---|---|---|
| `plate` | `brne-plate` | A box that groups things, such as a Card | `rest` | no |
| `overlay` | `brne-overlay` | A box that floats over the page: Popover, the list of a Select | `rest` | no |
| `raised` | `brne-raised` | A control that a person presses, such as a Button or a Toggle | `rest`, `hover`, `pressed`, `chosen` | yes |
| `flat` | `brne-flat` | A control with no body at rest: a ghost Button, a row of a list, an item of a menu | `rest`, `hover`, `chosen` | no |
| `row` | `brne-flat brne-row` | A row of a Table | `rest`, `hover`, `chosen` | no |
| `link` | `brne-link` | Words that a person presses: a Button of the kind `link` | `rest`, `hover` | no |
| `well` | `brne-well` | A place that takes a value: Input, Textarea, Select | `rest` | no |
| `track` | `brne-track` | A groove that holds something: the Slider, the Progress, the bar of the Tabs | `rest`, `chosen` | no |
| `choice` | `brne-choice` | An item in a track, such as one tab | `rest`, `hover`, `chosen` | no |
| `thumb` | `brne-thumb` | A thing that slides in a track | `rest`, `chosen` | no |
| `meter` | `brne-meter` | The filled part of a track | `rest` | no |
| `note` | `brne-note` | A label or a message with a tone: Badge, Alert, a chip | `rest`, `hover`, `chosen` | yes |
| `bar` | `brne-bar` | A strip of controls that stays while content scrolls: the top and the bottom of a Page, a Toolbar, a PlayerBar | `rest`, `scrolled` | no |
| `check` | `brne-track brne-check` | A mark that is on or off: Checkbox, Switch | `rest`, `chosen` | no |
| `dialog` | `brne-overlay brne-dialog` | The box of a Dialog | `rest` | no |
| `tip` | `brne-overlay brne-tip` | The small box of a Tooltip | `rest` | no |
| `knob` | `brne-thumb brne-knob` | The knob of a Switch | `rest`, `chosen` | no |
| `handle` | `brne-thumb brne-handle` | The handle of a Slider | `rest` | no |

- The state comes from the attributes that the part has already, such as `aria-pressed`, `data-state`, and `data-highlighted`. One table in the contract file lists the selectors. No part writes a class for a state.

- `hover` and `pressed` apply only to an element that a person can press. A `raised` box with no action shows no hover. A `row` is the exception. It shows the pointer so that a person can follow the row across the Table.

- One element has one material, and a finer one of that material when it has one. An agent can put a material on a box of its own. The box then follows each skin.

- A child of a material does not set the colour of its text. A skin can give a chosen row another ink, and the child must follow it. The grey text follows too, because the material sets it for its children.

### Finer materials `materials.finer`

`check` is a finer material of `track`. `dialog` and `tip` are finer materials of `overlay`. `knob` and `handle` are finer materials of `thumb`. `row` is a finer material of `flat`. A skin can leave them out. The part then has the look of the wider material, as before. A skin that gives one gives the whole look, and nothing comes from the wider material.

Thus Tabs and a Checkbox can look different. So can a menu and a Tooltip, and the knob of a Switch and the handle of a Slider.

### Bars `materials.bar`

- `rest` is the look with no content behind the bar. `scrolled` is the look while content lies behind it. A bar can also have a look for `inactive`. While content lies behind the bar, `scrolled` wins over it.

- A Page finds this by itself. It puts `data-scrolled` on its top when content is above the view, and on its bottom when content is below the view.

- A fill of `scrolled` with a strength, such as `card/72`, lets the content of a Page go behind the bar. The Page then gives the content the same space back, and it keeps the keyboard focus clear of the bar. With each other fill, the bar stays beside the content.

- `lineSides: "facing"` puts the line only on the side that faces the content. Thus one recipe is right for a top and for a bottom.

- Only the outermost bar draws. A Toolbar in the top of a Page does not draw a second one.

- A `scrolled` look that lets content show through needs a blur of 8 or more and a strength of 50 or more. The same holds for a popup.

- `scrolled` cannot change the sides of the line, because the bar would then change its height, and the content would move.

- With less transparency, with forced colours, and in print, no content goes behind the bar.

- A full bar with an outer shadow lies over the content. Without this layer, the content hides the shadow.

- A Toolbar or a PlayerBar that is not in a Page stays at `rest`. A page can put `data-scrolled` on it.

### States `materials.states`

A state is an attribute that the part has already. A skin gives a look for a state, and the look names only what changes. The table of materials lists the states that a skin must give. This table lists the states that a skin can give. Without one, the part looks as it does at `rest`, or as it does when it is chosen.

| State | When | Materials |
|---|---|---|
| `inactive` | The window does not have the keyboard. The page has the mark `data-inactive`. | `raised`, `flat`, `row`, `link`, `choice`, `check`, `meter`, `note`, `bar` |
| `hover` | The pointer is on it | `plate`, `check`, and `row` when it is chosen |
| `focus` | It shows the focus mark. A `well`, a `choice`, and a `handle` also take the focus of a field inside them. | `plate`, `raised`, `flat`, `link`, `well`, `choice`, `note`, `check`, `handle` |
| `open` | Its popup or its section is open | `raised`, `flat`, `link`, `well` |
| `pressed` | A person holds it down | `plate`, `flat`, `link`, `choice`, `note`, `check`, `knob` |
| `dragged` | A person drags it | `plate`, `choice` when it is chosen, `handle` |
| `disabled` | It is off | `raised`, `flat`, `link`, `well`, `track`, `choice`, `thumb`, `meter`, `note`, `check`, `knob`, `handle` |
| `busy` | It works, such as the send button of a Composer, or a Button or a Toggle with `busy` | `raised`, `link` |

- When two states are true, the later one in this table wins. Thus the send button of a Composer looks busy while it sends, although it is also off.

- A chosen thing does not take these looks. It has looks of its own, with the names `chosen.hover`, `chosen.disabled`, and so on. Thus a skin that gives a grey `disabled` look does not hide that a Checkbox is on.

- A chosen row of a List that a person can press has two layers. The row has the chosen look, and its button lies over it. The button takes each `chosen` look, also one that berberine makes (`materials.left_out`). It takes no look of a row that is not chosen. In the default look it takes the plain `hover`, as before.

- A plate shows `hover`, `focus`, and `pressed` only when a person can press it, such as a Card with `onPress`. Below its content, such a Card has one real button that covers it. A control in the Card keeps its own press, also a Slider and a control that is off, and the Card then shows no look for the pointer. A person can select the text of the Card, and the end of that selection is no press. The focus mark lies outside the Card, also when the Card cuts its content.

- A busy Button keeps its width, its name, and the focus. A turning mark shows in place of its text, and a press does nothing. With Reduce Motion, the mark stands still.

- The `knob` of a Switch is pressed while a person holds the Switch down.

- The body of a `choice` changes only when it is chosen, and then only for `chosen.inactive`, `chosen.dragged`, and `chosen.disabled`. In each other state only the ink changes, because the label of a SegmentedControl is apart from its body.

- `corner` is the corner in points while a control is under the pointer, pressed, chosen, or dragged. It works on `raised`, `flat`, `choice`, `check`, and `note`. On a chosen row of a List, it wins over the corner of the row in `shape.sizes`. A Switch keeps the corner of a knob. The corner at rest stays in `shape`. A corner is not enough to tell a state, because another skin can give the shape.

- `surface.fade` is the strength of a thing that is off, in percent, also of its label. The default is 45. With more than 70, each control needs a `disabled` look that a person can tell from the look at rest.

- The focus mark always shows. A skin sets its colour with `focus`, and its width and its distance in `materials.sizes`. A `focus` look comes on top of the mark and never takes its place.

- The page of a widget sets `data-inactive` when its window loses the keyboard. A widget window rarely has the keyboard, so a person sees this look most of the time. The header of the window is a view of its own. A click on it also takes the keyboard from the page.

### Looks that a skin leaves out `materials.left_out`

A person must see that a control is open, that it takes a press, and that the pointer is on a chosen thing. The table of materials does not ask a skin for these looks. When a skin gives a material but not one of these looks, berberine makes the look.

| Material | Looks that berberine makes |
|---|---|
| `plate` | `hover`, `pressed` |
| `raised` | `open`, `chosen.hover`, `chosen.pressed` |
| `flat` | `pressed`, `open`, `chosen.hover`, `chosen.pressed` |
| `row` | `chosen.hover` |
| `link` | `pressed`, `open` |
| `note` | `pressed`, `chosen.hover`, `chosen.pressed` |

- `open` is the look at `hover` and the look at `pressed` together, with no change of the corner.

- Each other one starts from the look before it. For `pressed` that is `hover`, and for `chosen.hover` that is `chosen`. berberine lays 7% of the text colour over that fill.

- When a made look is too near to a look that the skin gives, the loader changes the made one.

- When the text loses too much contrast on the tint, berberine draws a line of 1 point inside the edge in its place. The line has half of the strength of the text, and then its full strength.

- The loader measures a made look as it measures each other look. When no way gives a look that a person sees, the loader refuses the skin and names the look to write.

- A look that the skin gives stays as it is. The made looks are not in the skin file.

- The default look gets no made look, because it must not change (`materials.base`).

- `choice` and `check` get none. A press on a chosen tab does nothing, and a Checkbox changes at once.

## Tones `materials.tones`

The tones are `neutral`, `quiet`, `accent`, `danger`, `error`, `success`, `warning`, `info`, and `clear`. A tone gives nine colours to the recipe: `fill`, `hover`, `pressed`, `ink`, `muted`, `line`, `shine`, `shade`, and `mark`. The colour `muted` is the grey text on the tone. On a strong fill it is the same as `ink`. The colour `mark` is the tone as text or as a line on a Card. Each one points at a colour role. The `neutral` tone has the fill `control`. A skin that leaves `control` out gets the fill of a Card there. berberine owns the tones. The contract also refuses a skin that hides the tone of a control or of a message at rest, under the pointer, or during a press. Thus a skin cannot make a danger Button look safe.

A tone does not pass to a child. A `raised` Button in a `danger` box is `neutral`, unless it names a tone.

## A skin `materials.skin`

A skin is one JSON file in `berberine/shell/src/skin/skins/`. It has a `version`, a `name`, a `title`, and one or more of the six layers.

| Layer | What it holds |
|---|---|
| `colours` | One value for each colour role, for `light` and for `dark` |
| `surface` | One recipe for each material, with the states that differ from `rest` |
| `shape` | The corner sizes `xs` to `xl`, the corner of a panel, the corner of a thumb, the density of the spacing, the sizes of the parts (`materials.sizes`), and the icons (`materials.icons`) |
| `type` | The font of text, of a title, and of code, the weight of strong text, the letter case of a control, and the text styles (`materials.text_styles`) |
| `motion` | The time and the curve of a control, of a panel that comes, and of a panel that goes, and how a popup comes in (`materials.motion`) |
| `arrangement` | How the pieces of a part stand beside each other (`materials.arrangement`) |

- A person can mix layers: the colours of one skin with the surface of another.

- A recipe has these properties and no other: `fill`, `sheen`, `ink`, `line`, `lineWidth`, `lineStyle`, `lineSides`, `shadow`, `blur`, `shift`, `corner`, and `underline`. Only a `link` can have an `underline`.

- A recipe names colours only by role or by tone, such as `tone.fill` or `shade/40`. It holds no colour value. Thus each surface works with each palette.

- The file holds data: names, numbers, and hex colours. It holds no CSS, no selector, and no address. Each number has a limit.

- A material that a skin leaves out comes from the base look. A skin that names a material gives each of its states, and a chosen state must change something.

- A `well` and a `check` always have a line of 1 point or more, because an error shows on it. So does a `track`, when the skin gives no `check`.

- Only the look at `rest` sets the width of the line. Thus a control keeps its size in each state.

- Text is never see-through. The fill of a `plate` or of an `overlay` can be glass, such as `popover/60`. With less transparency, each see-through fill of a box, a bar, a `well`, a `track`, and a `check` takes the colour that it has on a Card. The loader measures that colour. Thus a groove of `text/9` keeps its pale shade.

- The pointer changes only the ink of a `choice`, because its label can be apart from its body.

- These colour roles are optional. A skin that leaves one out gets the role in the last column.

| Role | What it is | Without it |
|---|---|---|
| `control` | The fill of a plain control. Thus a plain Button can stand out from the Card. | `card` |
| `divider` | The line between two rows or two parts of a page. A person must find a field by its `line`, but a `divider` can be faint. | `line` |
| `chosen` | The quiet fill of a chosen item. Thus a chosen item does not borrow the fill of a warning. | `fill` |
| `errorNote` | The fill of an error message, such as an Alert. `errorFill` stays the fill of a control that destroys. | `card` |
| `errorNoteLine` | The line of an error message | `error` |
| `clearFill` | The fill of a label with the tone `clear`, such as an outline Badge. It can be see-through. | No fill |
| `link` | The words of a link, such as a Button of the kind `link` | `text` |
| `info` | The text and the dot of a message that only informs | `text` |
| `infoFill` | The fill of a message that only informs | `fill` |
| `infoLine` | The line of a message that only informs | `hairline` |
| `series1` to `series5` | The series of a Chart. A Heatmap and an Avatar use them too. | `accent`, `success`, `accentPressed`, `errorFill`, `muted` |

## Sizes `materials.sizes`

A size does not fit a material. A size belongs to what a part is, and a material tells what a part is made of. An Input and a Textarea are both a `well`, and Tabs and a Slider are both a `track`, but no size is right for both. Thus the sizes are a list of their own, `shape.sizes`, with one entry for each kind of part.

| Kind | Fields | Parts |
|---|---|---|
| `button` | `height`, `side`, `icon`*, and `gap`* for `xs`, `sm`, `md`, and `lg` | Button, Toggle. `gap` is the space between an icon and the text. |
| `field` | `height`, `side`, `most`*, `gap`* | Input, Select, Combobox, NumberInput, DatePicker, Textarea, Collapsible. `gap` is the space between the label, the control, and the help, also for the label of a Slider, a ChipGroup, and a SegmentedControl. |
| `chip` | `height`, `side`, `gap`* | ChipGroup. `gap` is the space between the colour, the text, and the number of a chip. |
| `badge` | `height`, `side`, `gap`* | Badge. `gap` is the space between an icon and the text. The letters of the style `tag` must fit inside its line. |
| `tabs` | `height`, `side`, `gap`*, `most`*, `segment`* | Tabs, SegmentedControl, ClosableTabs. `segment` is the side of a segment of a SegmentedControl. |
| `checkbox` | `size` | Checkbox |
| `switch` | `width`, `height`, `gap`, and `knob`* with `off`, `on`, and `pressed` | Switch. `knob` is the width of the knob in each state. It never covers the `gap` or the line of the Switch, so a surface with a thick line makes a wide knob smaller. |
| `slider` | `track`, and `width` and `height` of the `thumb` | Slider, PlayerBar |
| `progress` | `height` | Progress |
| `row` | `height`, `side`, `start`*, `end`*, `corner`*, `outer`*, `gap`*, `trail`*, `lines`* | List, Table. Only a List has the fields with a star. `gap` is the space between the mark, the text, and the end of a row. `trail` is the space before the end of a row. Without it, `gap` counts there too. `lines` is the space between the title and the note. `corner` is the corner of each row. `outer` is the corner at the two ends of a List. |
| `divider` | `thick`, `inset` | The lines of a List, a Table, a Separator, a Toolbar, and a SplitView. A person drags the line of a SplitView, so it is 1 point thick or more. Only a List has the `inset`, which is the space at the left of the line. |
| `option` | `height`, `side` | The lists of a Select and a Combobox |
| `card` | `side`, `ends`, `gap` | Card |
| `notice` | `side`, `ends`, `gap` | Alert, StatusCard |
| `popup` | `width`, `side`, `ends`, `bottom`*, `gap` | Popover, and the calendar of a DatePicker, which has no `width`. `bottom` is the space below the content. Without it, `ends` counts there too. `gap` is the distance from the control, also for a menu. |
| `menu` | `least`, `most`, `side` | The lists of a Select and a Combobox. `least` and `most` are widths. `side` is the space around the options. |
| `dialog` | `width`, `side`, `gap`, `corner`*, `actions`* | Dialog. `actions` is the space between its Buttons, in the part DialogActions. |
| `tip` | `width`, `side`*, `ends`*, `bottom`*, `gap`*, `bare`* | Tooltip. `bottom` is the space below the text. `gap` is the distance from a control with a body. `bare` is the distance from words with no body, such as a link. Without `bare`, `gap` counts for both. |
| `avatar` | `corner`, and `sm`*, `md`*, and `lg`* | Avatar. The last three are the size of the box. |
| `dot` | `size`, `gap` | StatusDot. `gap` is the space between the dot and its label. |
| `facts` | `across`, `down` | KeyValue. `across` is the space between a label and its value. `down` is the space between two rows. |
| `stat` | `lines`, `unit` | Stat. `lines` is the space between the label, the number, and the note. `unit` is the space between the number and its unit. |
| `cell` | `size`, `gap` | Heatmap. `gap` is the space between two cells. The palest cell has 12% of `series1`. When that colour is pale, berberine gives the cell more, so that a person sees it on a Card. |
| `chart` | `corner`, `mark`* | The bars of a BarChart. `mark` is the corner of the small colour marks in the legend and in the Tooltip of each chart. |
| `group` | `gap` | Toolbar, ChipGroup, and other groups of controls. The gap can be 0. Two Buttons then touch, so each Button and each chip needs an edge that a person sees (`materials.refuses`). |
| `focus` | `width`, `gap` | The focus mark of each control. `gap` is the distance from the control. A mark that lies inside its control, such as in a tab, has no gap. |
| `bar` | `side`, `ends` | The top and the bottom of a Page, and a bar with a body |
| `page` | `side`, `width`*, `gap`* | The middle of a Page. The space around a widget with no Page stays 12 points in each skin, because many pages undo it with a margin of -12 points, and the install check measures it. `gap` is the space between the parts of a program, such as between two cards. |

- `side` is the space at the left and at the right. `ends` is the space at the top and at the bottom. Each size is in points.

- A skin names only the kinds that it changes, and gives each field of that kind. A field with a star can stay out.

- `most` is the widest that a part becomes, with its label. A part never becomes wider than its place. A menu never becomes narrower than its control, and its `least` never makes it wider than the window. Tabs never become narrower than their texts.

- The gap of a popup and the corner of a bar are numbers in code, not in CSS. The part reads them from the page when it draws, so they follow a change of the skin too.

- An agent page sets the space between its own cards. No part does that for it.

- A size is exact. The density moves only the sizes that the skin does not give. If the density also moved a size of the skin, a height of 36 points could become 32.4 points, and its edge would be between two pixels.

- The default stays in the class of the part. Thus a new kind changes no part until a skin names it.

- A class that an agent puts on a part wins over a size of the skin.

- Each control takes a click on 24 by 24 points or more, whatever its size on the screen. Most parts have a least size of 24 points. Only a low density meets it. A bar of tabs is 30 points high or more. The width of a Button and of a tab comes from their text, so one with a single narrow letter can be about 20 points wide. These least sizes are in the default of the part, so a size of the skin stays exact and a class of an agent wins. The Checkbox, the Switch, the close mark of a tab, and the button of a ClampedText are smaller on purpose. The class `brne-reach` gives them an empty box of 24 points around their middle.

- The box of `brne-reach` is in the normal flow and makes no layer. Thus a header with no `z-index` covers a control that scrolls under it, as before. When two controls stand closer than 24 points, the later one takes the click in the strip that both boxes cover. A small control at the very end of a box that scrolls can add up to 4 points to the length of that box.

- `sizes.ts` holds the bounds. Some relations need a rule of their own. The heights of a Button do not fall from `xs` to `lg`. An icon leaves 2 points or more above and below it. A knob is not higher than its room in the Switch. The `least` of a menu is not more than its `most`. The thumb of a Switch is 8 points or more inside the thickest line, and has room to move. The thumb of a Slider is not lower than its track.

## Icons `materials.icons`

`shape.icons` sets how the icons look. The icons come from Lucide. Each one is a drawing of lines on a square of 24 units.

| Field | Values | What it does |
|---|---|---|
| `line` | 1.25 to 3, and 2 when it is out | The thickness of each line, in units of the square. A line of 2 is 1.33 points thick in an icon of 16 points. |
| `ends` | `round` (the default), `square` | The ends and the corners of the lines |
| `sizes`* | `tiny`, `small`, `normal`, `large`, `huge` | The sizes of the icons in points. The default sizes are 12, 14, 16, 20, and 24. |

- Each part reads one of the five sizes. The icon of a Button is not one of them, because `shape.sizes.button` has it.

- An icon that a page draws with a line of its own keeps that line. A size class of an agent wins too.

- The line of the smallest icon is 0.75 points thick or more. A thinner line fades away.

- The line fits the words of a Button. An icon of the size `normal` has a line from half of the thickness of a letter to 1.6 times that thickness. The loader estimates this thickness from the size and the weight of the text style `control`. It checks this only when the skin has both `icons` and `type`.

- A skin cannot pick another set of icons.

## Text styles `materials.text_styles`

A text style says how one kind of text looks. The kind is what the text does, and not the part that shows it. Thus a skin sets the text of 30 parts with a few names. `type.styles` holds them.

| Style | Class | Text | Default size and line |
|---|---|---|---|
| `title` | `brne-text-title` | The title of a box: Card, StatusCard, Dialog, Empty | 14, 20 |
| `heading` | `brne-text-heading` | A small title in a box: Alert, Message, the month of a DatePicker | 12, 16 |
| `body` | `brne-text-body` | The text that a person reads, and the text of the page itself | 14, 20 |
| `caption` | `brne-text-caption` | A quiet line beside the body: the note of a List row, the label of a Stat, a Tooltip | 12, 16 |
| `label` | `brne-text-label` | The label, the help, and the error of a field | 11 |
| `field` | `brne-text-field` | The value in a field, and the options of its list | 14, 20 |
| `control` | `brne-text-control` | The words on a Button, and the head of a Collapsible | 14, 20 |
| `controlSmall` | `brne-text-control-small` | The words on a small Button, a tab, a Toggle, and a chip | 12, 16 |
| `tag` | `brne-text-tag` | A Badge | 11, 16 |
| `number` | `brne-text-number` | The number of a Stat | 24, 32 |
| `numberLarge` | `brne-text-number-large` | The number of a large Stat | 36, 40 |
| `numberHero` | `brne-text-number-hero` | The number of the biggest Stat | 60, 75 |
| `axis` | `brne-text-axis` | The words and the numbers of a chart, and the names beside a Heatmap | 12, 16. The names beside a Heatmap have 10, 12. |
| `initials` | `brne-text-initials` | The letters in an Avatar of the normal size | 12 |

- A style has a `size` and a `line` in points. It can have a `weight`, and a `spacing` of the letters in parts of the size.

- `initials` has no `line`, because its letters stand alone. A small Avatar has 5/6 of its size, and a large one has 4/3 of it.

- A skin names only the styles that it changes. A style that it leaves out stays as it is today.

- `title` and the three numbers use the title font of the skin. The base look has no title font for them, so the default look does not change. Only the title of a Dialog has one there, as before.

- Some parts have a default of their own. The title of a Card is 13 points today, and the title of a StatusCard is 14. A second class, such as `brne-own-card`, holds that default. It is not in the contract. As soon as a skin gives `title`, both titles have that style.

- The classes are in the layer `brne-skin`. Thus a class of an agent, such as `text-lg`, always wins. Before this version, the order in the sheet decided.

- The sheet writes the line as a multiple of the size, rounded up at the fourth decimal. A longer number loses its last digits in the build, and the text then stands half a point too high.

- The multiple has a second use. A child with another size then gets a line that fits, as with `text-sm` today.

- `Text` with the size `xs` or `sm` reads `caption` and `body`. The sizes `base`, `lg`, and `xl` are a choice of the agent, and a skin does not change them.

- The bounds keep each text inside the smallest control that a skin can make. The text of a field, for example, has a line of 22 points or less, because a field can be 28 points high with thick lines.

## Motion `materials.motion`

`motion` is a layer of its own. A person can thus take the motion of one skin and the surface of another.

| Field | What moves | Default |
|---|---|---|
| `control` | A Button under the pointer, the knob of a Switch, a tab, the bar of a Progress | 150 ms |
| `panel` | A popup or a Dialog that comes in, a Collapsible that opens, the side of a SplitView | 100 ms for a popup, 150 ms for the others |
| `leave` | The same things when they go | The same as `panel` |
| `arrive` | A row that a List or a Table gets while a person looks at it, and an Alert that appears | They show at once |
| `chart` | The bars and the lines of a BarChart and a LineChart, and the small box of each chart that follows the pointer | The bars and the lines change at once. The box takes 400 ms. |

- Each one has a `time` in milliseconds and a `curve` of four numbers, as `cubic-bezier` in CSS. A curve can go past its end and come back.

- `panel.entry` says how a popup comes in. It goes the same way back. `{ "kind": "fade" }` is the default. `{ "kind": "slide", "by": 8 }` moves it 8 points away from the control that opened it. `{ "kind": "grow", "from": 0.95 }` makes it grow out of that control. Both fade too.

- A `time` of 0 is allowed. A menu that shows at once and fades away has a `panel` of 0 and a `leave` of 150.

- A skin gives `control`, `panel`, and `leave` together, because one time alone makes a mix that nobody saw. `arrive` and `chart` are optional.

- The class `transition-colors` of an agent follows `control` too, unless the agent gives a time.

### Rows, Alerts, and charts `materials.motion.data`

- `arrive.entry` says how a new row comes in. `{ "kind": "fade" }` and `{ "kind": "slide", "by": 8 }` are the two ways. A slide comes from above, and it fades too.

- A row that opens together with its List or its Table does not move. This is also true for a row that comes in the first 600 ms, because the first data often comes a moment later. Only a row that comes after that moves in.

- An Alert follows the thing that it stands in: the page, a tab, a Popover, or a Dialog. It moves in only when it comes later than that thing.

- A row or an Alert moves in one time. It stays still when its List hides and shows again, or when the row changes its place.

- No row and no Alert moves in while nobody sees the window. Thus a picture of a minimised window shows them whole.

- A List and a Table of a program find each row again by its words. First they compare all the words, then the title or the first cell, and then the words without their numbers. Thus a new row at the top is the row that moves, also while each value changes.

- An agent that writes its own page gives each row a key that belongs to its content. With the place of the row as its key, the wrong row moves in.

- A row or an Alert that goes away is gone at once. The page takes it out, so no sheet can move it.

- The bars and the lines of a chart draw themselves when the chart shows. When a value changes, they go from the old value to the new one.

- The curve of `chart` stays between its two ends. A bar that runs past its value tells a wrong number for a moment.

- A chart in a window that nobody sees changes at once. Thus a picture that an agent takes of a minimised window shows the real values.

- An agent that draws its own chart gives the pace to it with `useChartMotion` of `@berberine/shell/ui/chart.tsx`: `<Bar {...useChartMotion()} />`. Without it, such a chart keeps the pace of its library.

### Reduce Motion `materials.motion.reduced`

- With Reduce Motion of macOS, nothing moves over the screen. The knob of a Switch, the handle of a Slider, the bar of a Progress, and a pressed Button jump to their place. Before this version, they moved.

- A popup, a panel, a new row, a new Alert, and a chart show at once. The small box of a chart jumps to the pointer.

- A colour can still change slowly, because that is no movement.

- This is a fixed look (`materials.fixed`). No skin and no class of a page can bring the movement back on a material.

- The pulse of a StatusDot becomes a still ring, so a person still sees that the thing runs.

- Loops, such as the wheel of a Button that waits, belong to berberine. A skin cannot change them.

## Arrangement `materials.arrangement`

The layer `arrangement` tells how the pieces of a part stand beside each other. berberine writes each form, and a skin picks a form by its name. Thus a skin holds no layout of its own.

| Name | Forms, the default first | Parts |
|---|---|---|
| `actions` | `start`, `end`, `fill` | The Buttons at the end of a Card, a StatusCard, and a Dialog. With `fill`, they share the whole width. |
| `labels` | `above`, `beside` | The label of a Select, a Combobox, a NumberInput, a DatePicker, a Textarea, a ChipGroup, and a SegmentedControl |
| `rows` | `lines`, `apart` | List. With `apart`, a small space stands between two rows, and no line. |
| `tabs` | `fit`, `fill` | Tabs. With `fill`, the bar is as wide as its place. |
| `popups` | `mixed`, `start`, `center`, `end` | The edge at which a Popover, a menu, and a calendar line up with their button. With `mixed`, a menu starts where its button starts, and a box stands in the middle. |
| `titles` | `start`, `center` | The title of a Dialog, and the head of a Card with no action |
| `tick` | `end`, `start` | The mark of the picked option in a Select and a Combobox |

- A form changes only where a piece stands. It never changes the order in which a screen reader reads, or in which the Tab key moves. The pieces show in that same order, from the top and from the left.

- In the form `beside`, 12 points or more lie between a label and its control.

- A label that the author hides takes no place in the form `beside`. That part looks as it does with `above`.

- Each name can stay out. The part then has its default form.

- A layout class that an agent puts on a part wins over a form.

- `arrange.ts` holds the forms. A new form is one entry there. An older app does not know it, and asks for an update.

## What a skin cannot change `materials.fixed`

- The behaviour, the structure, and the order of the content.

- The focus mark. A skin gives its colour, and the colour must pass the contrast check.

- The mark of an error, and the looks for forced colours, for more contrast, for less transparency, and for less motion. They win over each skin and over each class of a page. There is one exception. With less transparency, a skin keeps its shadows, because a shadow can be the edge of a button or the mark of a chosen row. The glass and the see-through fills go.

- The meaning of a tone, the least size of a control, and the look of a disabled control.

- The replacement of a component. If a look needs another structure, such as folder tabs, berberine adds a form of its own, and a skin picks it by name. No look of this version needs one.

## What the loader refuses `materials.refuses`

`readSkin` in `load.ts` is the only way in. It checks the form of the file first. Then it measures what a person sees, and tells the path, the score, and the limit.

| It refuses | Limit |
|---|---|
| Text or grey text with too little contrast on a surface, in each state, tone, and mode, also at each stop of a sheen and at seven points between two stops. A control is measured on the page, on a Card, on each popup, and on a bar, with the sheen of that box. | 4.5 |
| A focus mark, a field, a Checkbox, its tick, or a thumb that a person cannot find, on a Card or on a popup. The tick and the knob are measured in each state that the skin gives to a `check`. | 3 |
| An empty track that has the look of the Card or the popup below it | A distance of 0.03 |
| The filled part of a track that has the colour of the track, also in a window that does not have the keyboard | A distance of 0.07 |
| A line that is thinner than 1 point. A `double` line counts as `solid` below 3 points. | 0, or 1 to 3 points |
| A hover or a chosen look that is the same as the look at rest, or a press that is the same as the hover or as the look at rest. A blur, a shadow, a sheen, or a line that nobody can see does not count. A sheen that turns by one degree does not count, because the loader compares what a person sees and not the data. A Button is measured in each of its tones. | A distance of 0.03, or another place |
| A control that moves between two pixels, or that moves away from the pointer | Whole points, and at most 4 points between two looks |
| A main Button or a danger Button that looks like a plain one | A distance of 0.07 for the fill, the line, and the text together |
| A plain Button or a quiet Button with a full fill in the colour of the main Button, also when its line is different. The check runs when the tone gives half of the fill or more, with the sheen counted. A skin whose Buttons all have the fill of the Card, and whose line and text tell the tone, is right. | A distance of 0.1 between the fills |
| A pattern (`sheen.every`) whose first and last stops are almost at one place, because a browser paints one flat colour for it | 2 points from the first stop to the last one |
| A message with the tone `error`, `success`, or `warning` that a person cannot find on the window, on a Card, or on a popup | A distance of 0.028 for the fill, the line, or the shadow. The loader adds the light that a screen reflects, because two dark colours look more alike on a real screen. |
| A plain control or a message that is the same as the Card or the popup below it | A distance of 0.03 |
| Grey text that is as strong as the main text | The contrast of the text is 1.2 times the contrast of the grey text |
| A divider that is stronger than the text, or than the line and the fill of a field | Not stronger |
| A veil that leaves the page behind a Dialog as clear as before | It takes 20% of the distance between the text and the page |
| A danger colour, a danger Button, or an error message that is not red | A red strength of 0.07 in OKLab, between pink and orange red. A fill with no colour is right when its text is red. |
| Two state dots, or two series of a chart, with almost the same colour. A `series3` that a skin leaves out is free, because it is near to `accent`. | A distance of 0.07 in OKLab |
| A warning or a success with the colour of the accent | The same distance |
| A series of a chart with the colour of the Card | A distance of 0.03 |
| A bar that nobody can tell from the page or from a Card while content scrolls below it. A bar can be clear at rest, and a bar of frosted glass needs no edge. | A distance of 0.03 |
| A chosen item with the fill of a warning | A distance of 0.03 |
| A row of a Table whose hover nobody can follow. It only helps to read, so a faint one is right. | A distance of 0.012 |
| A row whose hover does not show on a popup | A contrast of 1.09 on its fill, and 1.05 on each stop of its sheen |
| In the dark mode, a popup that is darker than the page and the Card below it, or a Card that is darker than the page | Not darker |
| A Card that a person cannot find on the window, which has the colour `card`, or a popup that a person cannot find on the window or on a Card | A distance of 0.02 for the fill, the line, or the shadow |
| A popup whose shadow reaches less far than the shadow of a Card. A Tooltip is free. | Not less far |
| A veil that makes the page lighter | Not lighter |
| Coloured text that a Card or a popup hides: the text of an error, a success, a warning, an information, or a link. The sheen of the box counts. | 4.5 |
| A focus mark that a person cannot find on a Card, a popup, a bar, a chosen tab, or a chosen row | 3 |
| Text over an inner shadow that reaches the text. The loader takes the distance between the text and the inner side of the line from the sizes of the skin, in the smallest control of that material. | The limits of that text |
| An icon over an inner shadow that reaches the icon, with the distance from the same sizes | 3 |
| A focus mark in the middle of a shadow of its own colour. The loader reads the shadow where the mark lies, outside a control and inside a tab or a row. A shadow in the colour of a tone counts for each tone. | 3 on two of the four sides |
| A focus mark that a popup, a bar, or a Page cuts, because these boxes scroll | The width and the gap of the mark fit in `side`, `ends`, and `bottom` of the box |
| A control that is off and stands out more than the same control when it is on. The fill, the line, and the shadow count against the colour below the control, and the text counts against its own fill, with the strength of `surface.fade`. The loader refuses it when its strongest part and the sum of its parts are both more, or when its fill, line, and shadow alone are much more. | At most 0.03 more, and at most 0.33 more for the fill, the line, and the shadow alone |
| Two Buttons or two chips that touch, with no edge that a person sees between them. A line or an inner shadow at the top or at the bottom is no such edge. This counts only when `group.gap` is below 1. | A distance of 0.03 |
| Letters that do not fit inside the line of a Badge | The height without its lines is the size of `tag` or more. A line at the bottom takes the same room at the top. This counts for the Badge of the base look too, at the density of the skin. |
| An icon with an edge between two pixels | A whole number for each size of an icon |
| A state that a skin leaves out, when berberine can not make a look that a person sees (`materials.left_out`) | The limits of that state |
| A chosen look that is the same as the look at hover | A distance of 0.03 |
| The ink `muted` on a Card, a popup, a Dialog, or a bar, because its title would look like its quiet text | Not allowed at rest |
| A `flat` with a body at rest, because it hides the mark of a chosen row and takes the place of the main Button | A fill of 20% or less, and no sheen |
| A hard edge across a track, because one of its segments then looks chosen | 20% between two colours, unless the sheen goes from top to bottom |
| A success text that is not green, or a warning text that is not yellow, orange, or brown | A strength of 0.04 for that colour in OKLab |
| A text style whose lines lie over each other, or a body, a caption, or a field with lines that are too near | A line of 1 time the size, and 1.2 for `body`, `caption`, and `field` |
| Small text that is too heavy, or text that is too thin. A text style with no weight of its own can take the weight `strong`. | The weight 700 for a size of 11 or less, and the weight 400 for a size below 20 |
| An icon with a line that fades away, or that does not fit the words beside it | `materials.icons` |
| A title, a caption, or a label in the wrong order of size | `title` is not smaller than `body`. `caption`, `label`, and `axis` are not bigger. `control` is not smaller than `controlSmall`. The numbers do not get smaller. |
| A look for a state that is the same as the look that it changes, and a chosen look for a state that is the same as the look of that state when it is not chosen. Also a look for `inactive`, `focus`, or `disabled` that is the same as the chosen look, when the chosen one has no look for that state. | A distance of 0.03 |
| A control that is off and looks as if it is on. This counts only when `surface.fade` is more than 70. | A distance of 0.07 |
| The text or the tick of a control that is off, when nobody can find it. The strength of `surface.fade` counts, also when the skin gives no `disabled` look. | 1.5 |
| A thing that moves at one speed: a control, a panel that comes, a panel that goes, a row that arrives, or a chart. A popup that only fades has the curve of a panel too, because a Collapsible and a SplitView move with it. | The curve bends by 0.05 or more. With the time 0, each curve is right. |
| A popup that comes from far away, because it then lies over its own control for a moment | 12 points |
| A time that keeps a person waiting | 300 ms for `control` and `leave`, 400 ms for `panel` and `arrive`, 800 ms for `chart` |
| A chart whose bars run past their value | A curve between 0 and 1 |
| Initials that do not fit in the smallest Avatar of the skin | 1.7 times the size of the letters. With no `sizes.avatar.sm`, the smallest Avatar is 24 times the density. |
| Text on a glass bar or on a glass popup, measured over the colour of the text, the worst that can show through | 4.5, and 3 for grey text |

- The loader does not find each fault. It measures a sheen on a box of 96 by 32 points. It also measures a pattern of a small part, such as a Button or a Badge, on a box of 24 by 24 points, and the weaker of the two counts. On a much bigger box, a pattern with small steps can look different. It refuses a hover that only turns a pattern with steps of 8 points or less, because it compares the mean colour of such a pattern.

- Three faults are not refused. berberine takes care of them instead.

  - The focus mark lies inside a chosen tab and a chosen row. When such an item has a strong fill, the mark takes the colour of the text on that fill. The button of a chosen row does the same, also below the pointer. A control in a chosen row of a Table takes the mark that fits the fill of that row.

  - A see-through Card is hard to read when it lies over text, as the side panel of a narrow SplitView does. Thus nothing shines through that panel, also when the Card is frosted glass. It has the colour that the Card has on the window.

  - A person who cannot tell red from green needs a word, not only a colour. Thus each part that shows a state has a label, and the loader does not compare the colours for this.

- The loader does not refuse a small click box. Each part takes a click on 24 by 24 points or more, also when the skin draws it smaller (`materials.sizes`).

- A skin with no colours is measured with the colours of the base look. A skin with no surface is measured with the surface of the base look.

- The base look breaks a few of these limits today. A skin that keeps the colours of the base look can keep these scores, but it cannot go lower. The base look is measured with its own sizes then, so a bad size of the skin has no excuse.

- A person can mix the colours of one skin with the surface of another. The contrast spec of the shell measures each mix of the six looks. The surface of Plain draws no lines, so it goes only with colours that give a plain Button its own grey. The loader measures only one skin. Thus the picker must measure a mix before it offers it.

## How the contract grows `materials.growth`

- `version` stays 1 while a change only adds something.

- Each addition says what a skin without it gets: the wider material, the role in `falls`, or the class of the part.

- The skins of each round are frozen in `berberine/shell/tests/fixtures/old-skins/`. A test loads each of them.

- No skin can leave the repository yet. Until that day, a new check may refuse a frozen skin for a fault that a person sees. The test names each of these skins and its fault. Today they are the first Frost, the first three versions of Terminal, and the third Ink.

- After that day, a change that refuses a frozen skin needs a new `version`.

- An older app that reads a newer skin tells which fields it does not know, and asks for an update. It does not drop them without a word.

| Later need | Where it goes |
|---|---|
| More forms | One entry in `arrange.ts`, with its default first |
| More states | One entry in the list of states, as `open` |
| More text styles | One entry in the list of styles, with its default |
| Motion of one part | A finer entry in `motion`, as with the materials |
| More colour roles | One entry in the list of roles, with `falls`. The next one is the text on a full success fill. Today `success` is the text of a success message, so its fill must stay pale. |
| Another set of icons | One entry in `shape.icons` |

## How it runs `materials.compile`

```mermaid
flowchart LR
  A[skin file, JSON] -->|check| B[contract]
  B --> C[compile]
  C --> D[one style sheet]
  D --> E[each page: layer brne-skin]
  F[parts: material, tone, state] --> E
```

- `contract.ts` holds the materials, the states, the tones, the colour roles, and the schema. `sizes.ts` holds the sizes, `text.ts` the text styles, `motion.ts` the motion, and `fonts.ts` the fonts that the app brings. `sheen.ts` draws a sheen for the loader. The types come from them. `load.ts`, `measure.ts`, and `fits.ts` hold the refusals. `left-out.ts` makes the looks that a skin leaves out.

- `compile.ts` turns a skin into CSS. It is a pure function. The build, a test, Storybook, and later the app call the same function.

- The rules go into the cascade layer `brne-skin`, between the components and the utilities. The base look is in its first part, the active skin is in the second, and the fixed looks are in the last.

- The page picks a skin with five attributes on `<html>`: `data-skin-colours`, `data-skin-surface`, `data-skin-shape`, `data-skin-type`, and `data-skin-motion`. The mode, light or dark, stays with `prefers-color-scheme`.

- A built page has the layer and the base look too. Thus the app can serve the sheet of a later skin, and the page changes with no new build. The sheet goes to the start of `<head>`, before the sheet of the page, so that it sets the order of the layers.

- A page from before this version has no base look, and only four of the class names. The app serves it the skin and a second sheet that maps the old names to the materials (`skins.default`).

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

The first improvement round compared 332 stories with the version before it, in both modes, in 2,714 pictures. These are the changes on purpose.

| Part | Before | Now |
|---|---|---|
| Chart | The text of an axis and its lines had a fixed grey | They have the grey text and the divider of the skin |
| A class of an agent on a part, such as `h-6` on a Button | It could lose against the size of the part | It wins |
| `border-b` of an agent on a Toolbar | It had the colour of the text or of the page | It has the line of the bar |

The second improvement round changes the default look only in these cases.

| Part | Before | Now |
|---|---|---|
| Each control, with Reduce Motion | The knob of a Switch, the bar of a Progress, the mark of a SegmentedControl, and a pressed Button moved slowly | They jump to their place |
| A text class of an agent on a part, such as `text-lg` on a Button | It could lose against the text of the part | It wins |
| The main Button and the danger Button | They had no hover look | A thin layer of the colour of their text lies over the fill, at 10%. Material Design does the same. |
| The quiet Button, `secondary` | Its fill became paler under the pointer, and on a popup nothing changed | A thin layer of the colour of the text lies over the fill, at 8% |
| Grey text in the dark mode | `#8A8578`. On a hovered row the contrast was 3.99. | `#948E80`, with a contrast of 4.5 |
| A pressed Button | It moves down by 1 point, and a click on its top edge could miss it | It keeps the place that it left, so the click arrives |
| A chosen row, a Badge, and a bar with Reduce Transparency | They lost their shadow, and a skin could lose the mark of its chosen row | They keep it. The boxes and the controls of the base look stay flat, as before. |
| A chosen row in the high contrast mode of Windows | Nothing showed that it was chosen | It has a frame |
| A Badge that is a link, with Reduce Motion | Each of its properties could move | Only its colours change slowly |

The third improvement round changes a look only in these cases.

| Part | Before | Now |
|---|---|---|
| StatusDot with `pulse`, with Reduce Motion | It looked like a dot with no pulse | A still ring lies around the dot |
| A success message in the dark mode of Plain | Its fill was almost the colour of the window | Its fill is a clear dark green, `#2A3512` |
| A popup in Terminal | It came in at one speed | It starts fast and comes to rest slowly, in the same 90 ms |
| A title in Plain, on a page that an agent built | It had the font of the computer | It has Bricolage Grotesque, from the files of the app |
| A sheen between two colours | The browser mixed the colours in a way that the loader did not measure | The browser mixes them in sRGB, as the loader does |
| A bar with a sheen and no fill, with Reduce Transparency | It lost its sheen and was clear | It keeps its sheen. No content lies under it then. |
| Checkbox, Switch, the close mark of a tab, and "Show more" | They took a click only on their own box, such as 16 by 16 points | They take a click on 24 by 24 points or more. They look the same. |
| A small Button, a chip, and a bar of tabs at a low density | At the density 0.875 they were 21 and 28 points high | They are 24 and 30 points high or more. At the default density they look the same. |
| A SegmentedControl with one-letter options in a box that fits them | Each segment was about 15 points wide | Each segment is 24 points wide or more |

The sixth improvement round changes the default look only in this case.

| Part | Before | Now |
|---|---|---|
| Toolbar, ChipGroup, and other groups of controls | A Button beside the focused one could cover a part of its focus mark | The focused Button lies above the one beside it. The group makes a layer only while it has the focus. |

The sixth improvement round changes Plain in these cases. The comparison has pictures of 351 stories in both modes.

| Part | Before | Now |
|---|---|---|
| A Button with an open popup, and the header of an open Collapsible | They looked the same open and closed | They are darker while they are open. The body, the edge, and the place stay. |
| A row, a tab, or a Button with no body, during a press | It looked as it does under the pointer | It is darker than under the pointer |
| A chosen chip or Toggle under the pointer or during a press | Nothing changed | Its chosen colour gets a tint of the text colour |
| A chosen row of a List under the pointer or during a press | It became grey, as a row that is not chosen | It keeps its chosen colour, with a tint of the text colour |
| A row of a Table under the pointer | It had half of the grey fill that a row of a List has | It has the whole fill, as a row of a List |
| The lowest step of a Heatmap in the light mode | It was almost the colour of the page | It has 20% of the accent colour |

## Checks `materials.checks`

| Check | It fails when |
|---|---|
| The loader spec of the shell, `tests/skin-loader-holes.spec.mjs` | A role reads a property that a material changes, or a fault that a person sees loads. The faults are a grey popup with a control that nobody can read, a control that leaves the pointer, a state that does not show, a main Button that looks plain, and a message with no frame. |
| The bad looks spec of the shell, `tests/skin-bad-looks.spec.mjs` | A skin loads with one of these faults: a text that is gone in the middle of a sheen, a state that only its data tells, a colour that does the wrong job, or a thing that moves at one speed |
| The contract spec of the shell | A skin file breaks the schema, a skin of an earlier round does not load, a refusal does not fire, a size loses against the wrong class, or a generated file in git is old |
| The contrast spec of the shell | A colour pair of a skin is under its limit, or the text of a material is, in one of its states, tones, or modes. It also fails when a person cannot see a field, a thumb, or the active row of a popup, or cannot tell apart two series of a chart, two state dots, or the main Button and the danger Button |
| The text and motion spec of the shell | A style reaches no part, a part names a style that does not exist, a line does not have its whole height, a popup has a time of its own, a row that opens with its List moves, or a material can still move with Reduce Motion |
| The specs `tests/skin-reach.spec.mjs`, `tests/skin-press.spec.mjs`, `tests/skin-more-states.spec.mjs`, `tests/skin-two-values.spec.mjs`, and `tests/skin-fits.spec.mjs` of the shell | A part does not follow the material, the state, or the size that this document gives it, or two parts that touch look like one |
| The spec `tests/skin-last-looks.spec.mjs` of the shell | A look that nobody can tell or read loads, or a look that a skin leaves out does not show |
| `tools/brand-classes.mjs` | A part draws a surface of its own in place of a material |
| `tools/skin-served.mjs` | A page that was built before a skin existed does not wear it, or one layer changes another one. It also fails when the title font of a skin does not load there, when a header with no `z-index` does not cover a control under it, or when a size class of an agent loses. It fails too when a row that opens with its List moves, when a new row does not move, or when a row moves with Reduce Motion. `tools/fixtures/skin-reach.mjs` holds its checks for a row of a Table, a link, a Card that a person presses, a busy Button, a bar, a knob, a Tooltip, a popup, a Dialog, and two Buttons that touch. |
| The stories `Text Styles` and `Motion` | A popup does not have the time of the skin, or does not come to rest at its place |
| The stories of Page | Content does not go behind a glass bar, the focus stays behind a bar, or a child that fills the middle does not fit |
| `berberine/storybook/check.mjs` with a skin | A story has an error, is wider than 320 points, loses its focus mark, or has a control with a click box under 24 points at the smallest density. In the dark run, which has Reduce Motion, it also fails when any part has a transition that moves it |

## What this level cannot do `materials.limits`

- Parts of one material change together. A skin cannot give an Alert a bar at its side and keep a Badge as it is, because both are a `note`. A finer material is the way out, as `check`, `tip`, and `dialog` show.

- Parts share the corner sizes, except an Avatar, a Dialog, a row, and a bar of a chart. A Button as round as a pill gives a Textarea round corners too.

- A `well` has no look for the pointer or for a dragged file. An ImageUpload draws these looks by itself.

- A skin that gives no `link` keeps the link of the default look, because a link has no wider material.

- An icon can lie between two pixels at a density other than 1, when the skin does not give the sizes of the icons. Give `icons.sizes`, and `icon` in each size of `button`.

- The focus mark of a row under the pointer has the colour `focus`, also on a strong fill of `hover`. Only on a chosen row does it take the colour of the text.

- A Card with `onPress` and a row of a List are layers of their own. Thus a header that stays at the top needs a `z-index` to cover them. A control needs none.

- A skin cannot change a structure.

- A skin cannot pick a font for one text style. The titles and the numbers have the title font, and all other text has the text font.

- A row and an Alert cannot leave with a movement. The page takes them out before a sheet can act.

- The gap between a Badge and its text is fixed. Thus a `tag` has 12 points or less.

- A bar does not know that a child scrolls inside the middle, such as an editor. It then stays at `rest`.

- Under a glass bar, the middle of a Page is a layer of its own. A fixed box that an agent puts in the middle, such as a drop zone over the window, then lies below the bars. A Dialog does not have this problem.

A new material, or a form that a skin picks by name, is the way out of each limit. Add one only when a real skin needs it.

## Not in this version `materials.later`

- Marks, such as brackets around the word of a Button. `skins.levels.next` tells why they are the next step.

- The switch in the app. The key `skin.name` of `skins.foresight` is free for it. The app already serves one sheet to each page, and the header and the dock read the same skin (`skins.default`). On 2026-12-31 the operator held the switch back.

- A skin from another person: the import, the message for each refused value, and the preview. The loader refuses a skin that a person cannot read (`materials.refuses`). It still takes many inner shadows that lie over each other.

- A line in the guide for agents that names the materials.

- The colours of the base look stay in `skins.tokens.json`, because Electron main reads them.
