# Pitfalls of the skins work `skins.pitfalls`

This page lists what went wrong, or almost went wrong, while berberine moved its parts onto skin materials (spec `materials`). Read it before you add a material, a part, or a skin. Each row says what happens, and what holds it now.

## In the style sheet `skins.pitfalls.css`

| Pitfall | What happens | What holds it |
|---|---|---|
| A custom property that uses `var()` gets its value where it is declared | A recipe on `<html>` reads the tone of `<html>`. A danger Button then looks neutral. | The compiler writes a recipe as a rule on the element, not as a variable on the root. |
| A tone passes to each child | A plain Button in a danger box turns red. | Each material sets the neutral tone first, with no weight. A tone class on the same element wins. |
| A utility class beats the skin | A leftover `border` or `bg-card` on a part hides the skin, and no error shows. | `tools/brand-classes.mjs` refuses a part that draws its own surface. |
| A dead class | The Button had `rounded` and `rounded-md`. The order in the built sheet decided, not the order in the code. A tidy copy of the class changed 606 pixels. | The pixel check. Do not trust the class list. Look at the result. |
| The first sheet sets the order of the layers | A page from before this work puts `brne-skin` after the utilities. Each class of the author then loses. | Each compiled skin starts with the full order, and the app puts it before the sheet of the page. |
| Some parts animate their colours | At a change of skin they are 150 ms late, so a person sees a widget that is half in the old skin. | Storybook turns the transitions off for the change. The app must do the same. |
| A layer below the utilities holds the error mark | `border-border` on a wrong Input hid the red line, also with forced colours. | These few rules have `!important`. In a layer, that wins over each later layer. |
| `!important` in `brne-core` holds the colour of the page | A skin can give the page a colour, but not a pattern or a picture. | Nothing yet. A page material is a later step. |
| The `background` shorthand in a recipe | It also removes a background image that an author set. | An author utility still wins, because it is in a later layer. |
| A skin has a wider line than the base look | The content moves by a pixel, and a thumb of fixed size leaves its track. | The contract limits the line width. A part with a fixed size draws its line inside. |
| A skin has no line | An Input with an error looks like each other Input, because the error shows on the line. | The contract refuses a `well` or a `track` with no line. |
| A calculation with no unit | `calc(1 * 0)` is a number and not a length. The browser drops the whole line, and draws one of 3 points. | The compiler writes `0px` in a calculation. |
| A pill corner on a field with many lines | The text runs into the curve. | The corner of a field stops at 16 points. Only a thumb can be a full circle. |
| Two sheets use one class name | The class of the `thumb` material was also the class of the scroll mark of a window. In a window of the app itself, the thumb of each Switch and Slider was invisible. The first version of the skins work brought this fault in, and no check of a part alone found it. | The scroll mark has a name of its own. A test reads the hand-made sheets for the class of each material. |
| The form of a class decides its place in the sheet | Tailwind puts `h-(--name)` before `h-8`, and `h-[var(--name)]` after it. With the second form, the class of an author loses. | Each size of a part has the form with round brackets. A test asks Tailwind for the order of each one. |
| A colour that falls back in one place only | A page from before the role `control` has no value for it, so a plain Button had no fill. | The compiler writes the fallback in each place that reads the role. `tools/skin-served.mjs` reads a page without the role. |

## In the text and the motion `skins.pitfalls.text`

| Pitfall | What happens | What holds it |
|---|---|---|
| The build makes a number shorter | `calc(32 / 24)` became `1.33333`. The line had 31.99992 points in place of 32, and the text moved by half a point in more than 20 stories. | The sheet has the multiple rounded up at the fourth decimal. A test counts each pair of size and line. |
| An option of a list has a fixed line in its padding | A skin with a bigger line makes the option higher than its size says. | The padding reads the line of the option itself, with `1lh`. |
| A text style adds a line height where there was none | The words of a chip took the line of the text around them. A selection of these words became less high. The pixel check found it, and a person would not. | A second check compares the computed text of each element in each story with the version before. The chip keeps the line around it. |
| A popup grows while the part measures it | A measure of the screen gives the small box, and the popup stands beside its place. | UI SDK measures the box without the movement. A run in Chrome compared the last place of a Popover, a Dialog, and a list with each kind of entry. |
| A popup moves with the same property that puts it in the middle | A Dialog uses `translate` to stand in the middle. A slide with `translate` moves it out of the window. | The entry uses `transform`, and no part uses it for a place. |
| Titles that differ by one point | A Card has a title of 13 points and a StatusCard one of 14. One style for both changes the default look. | The part keeps its own default in a second class, below each skin. |

## In the recipes `skins.pitfalls.recipes`

| Pitfall | What happens | What holds it |
|---|---|---|
| A recipe ignores the tone | The text of an accent box is white on white. This happened in the first draft of Frost, and the picture did not show it. | The contrast spec reads each skin, material, state, and tone. |
| A skin names a material and leaves out a state | The rest rule of the skin beats the hover rule of the base look, so the control feels dead. | The contract asks for each state of a material that a skin names. A chosen state must change something. |
| Small text on a new fill | A chosen row turns dark, its title turns white, and its grey note stays grey. | A material that changes its ink also gives the grey text a new value. A child does not set its own ink. |
| A surface with no lines | Plain draws no lines. With the colours of each other look, a plain Button had the colour of the Card and was gone. | The loader measures a plain Button against the Card and each popup. The contrast spec names the mixes that it refuses. |
| A Storybook that is older than a skin file | A run of each story passed in Plain, but the server did not know Plain and showed the default look. | An unknown skin name is an error now. Start Storybook again after a new skin file. |
| A skin from before a new check | Plain came with another pull request, and five of the new checks refused it. An error had no frame, and grey text on a hovered quiet Button had a contrast of 3.99. | It has its own fill for an error, a stronger green, and a lighter grey. Load each skin again after a new check. |
| The colours of one skin on the surface of another | 18 mixes hid a text or a thumb. Most of them used a bright accent as text. | The contrast spec reads each mix of colours and surface, in both modes. |
| Two roles with one meaning in one skin | The warning dot used the accent colour. In Terminal the accent is green, so a warning looked like a success. | The warning dot has its own colour, which follows the warning role. |
| A palette with few hues | In Terminal, success and the accent were the same green, so two series of a chart looked alike. | The contrast spec measures how far apart the chart colours are, and the dots of a state. |
| A sheen under the text | The fill passes the contrast check, and the bright end of the sheen does not. Later, both ends passed, and the middle did not. | The loader checks each stop of a sheen and seven points between two stops. |
| The browser mixes a sheen in another colour space | With `color-mix` in a stop, Chrome mixed the gradient in OKLab. A colour was 78 of 255 steps away from the one that the loader measured. | The compiler writes `in srgb` into each gradient. |
| A check compares data | A hover with an angle of 181 in place of 180 passed. No eye sees it. | The loader draws both looks on a small box and compares the colours. |
| A check adds up parts that lie over each other | The frame of a message was the sum of its fill, its line, and its shadow. A line in the colour of the fill counted two times, so a green message on a dark window passed. | The loader takes the strongest part, not the sum. |
| Two dark colours | They are apart in the numbers, but a real screen reflects light and brings them together. | The check of a message adds 1% light to both colours. |
| A check of one hue refuses a tinted Card | The fill of an error message falls back to the Card. In Frost the Card is a little violet, so the check of the red refused it. | A fill that is the Card counts as no fill, and the text must be red. |
| Accent as text | A yellow accent is a good fill and bad text. | The tone has a key of its own for text, `mark`. It points at the line of the accent, which is dark enough. |
| Blur needs something behind it | A widget window has only the page behind a Card. Glass looks flat there. | Frost makes its depth from light and shadow, and uses blur only as an extra. |
| The letter case of a control reaches a title | The title of a Card changed when the Card used the material of a control. | A Card is a `plate`. Only the control materials set the letter case. |
| A skin draws no fill | The main Button and a plain Button looked the same in Terminal. | The rest look of Terminal has a small tint of the tone, and the line of the tone. The loader measures the main Button against a plain one. |
| One fill for two jobs | The plain Button had the colour of the Card. On a Card it had only its line, and in a dark skin with no line it was invisible. | The role `control` is the fill of a plain control. The loader measures a plain control against the Card and against each popup. |
| One line for two jobs | A field needs a line that a person can find, and the divider of a list had the same colour. Thus no skin could have a quiet divider. The check of the field made this visible. | The role `divider` is the line between rows. Without it, the divider has the colour of the field. |
| A glass bar over text | The text of the bar lies over the text of the page. The contrast on the Card passes. | The loader measures the bar over a ground with the colour of the text, the worst that can scroll by. It also asks for a blur and a strength. |
| A check counts a change that nobody sees | A blur behind a full fill, or a shadow at 1%, passed as a hover look. The chosen row of Frost was a shadow that no eye finds on the colours of berberine. | The loader drops what is not visible before it compares two looks. |
| Two readers of one variable | A material changes the grey for the text in it. The role `muted` read the same variable, so a grey Dialog drew its fill in the colour of its own text. The loader measured the palette and passed it. | A role reads a variable that no material changes. A test compares the two lists. |
| A control is measured only on a Card | It also stands on the page, on a popup, and on a bar. Random skins had 636 texts that nobody could read. | The loader measures a control on each ground. A script makes random skins and reads each text in Chrome. |
| A shift moves the control from the pointer | In Ink, 4 of 12 slow clicks near an edge did not arrive. | The control keeps the place that it left with an empty box. The loader allows 4 points between two looks. |
| A rule of the base look stays under a skin | The base look keeps the place of a pressed Button with an empty box. In Terminal, no Button moves, so the box had no edge and filled the window. A press that ended far away still counted. | A skin takes each box away that it does not use. `tools/skin-served.mjs` presses a Button and lets go at the end of the page. |
| A sheen changes the ground | The loader measured the words of a tab on the fill of the groove, and the sheen of the groove made it dark. | Each stop of a sheen is a ground of its own. |
| A hover works only in the plain tone | The main Button had no hover, also in the default look, because its hover fill was its fill. | The loader measures each tone of a Button. |
| Paler is not always a change | A quiet Button on a popup has the fill of the popup, so a paler fill is the same fill. | A hover adds a thin layer of the text colour. It shows on each fill. |
| A chosen item borrows the warning colour | A skin with an orange warning had an orange chosen row. | The role `chosen` is the quiet fill of a chosen item. The loader refuses the fill of a warning there. |
| The active row of a popup is only a soft shadow | In Frost, a person could not see which row the keys were on. | The contrast spec measures the active row against the popup, in each mix. |

## In the parts `skins.pitfalls.parts`

| Pitfall | What happens | What holds it |
|---|---|---|
| Hover on a thing that no one can press | An Alert moves under the pointer. | The state table names the elements that a person can press. |
| A popup is not inside the box of the part | A rule that starts at the wrapper of the part does not reach the list of a Select. | The skin attributes are on `<html>`. |
| A second surface on the same element | Two materials on one element fight, and the later rule wins. | One element has one material. |
| A mark lies on top of a part, but not inside it | The close mark of the chosen tab was almost invisible in Terminal. It had the ink of the page, not of the tab. | The box around both has `brne-choice-label` and says that it is chosen. |
| A button covers a row, and the row draws the fill | The pointer is on the button, so the row shows no hover. | The button has `data-covers`, and the hover rule reads it. |
| A control is off with `aria-disabled` | It still changed under the pointer and during a press. | The state table leaves out each control with `aria-disabled=true`. |
| A part has a font of its own | The title of a Dialog kept the font of berberine in each skin. | The type layer sets the title font too. |
| Content goes under a bar | A Tab key moves the focus to a control below the bar, and a child that fills the middle becomes too tall. | The middle of the Page gives the space of the bars back as padding, and as `scroll-padding`. A story presses Tab through a long page and measures each focus mark. |
| A bar needs a layer of its own | The middle of each Page became a layer, also in the base look. A box of an agent that covered the window then lay below the two bars. No pixel check found it, because no story had such a box. | The layers exist only under a glass bar. A story puts such a box in the middle. |
| A part measures the content, and the content changes with no scroll | The bar shows that content is below it after the content is gone. | The Page observes the size of its bars, of its middle, and of each child of the middle. It also looks again, one time for each frame, when the content changes. The first version cancelled the waiting frame at each change. A clock that changes in each frame then kept the bar at its old look. |
| Less motion hides the meaning | The pulse of a StatusDot stopped by hiding it. A thing that runs then looked like a thing that does not run. | A still ring takes the place of the pulse. |
| A click box is as big as the drawing | A Checkbox took a click on 16 points, and at the smallest density a small Button had 21. | A part has a least size of 24 points, or the class `brne-reach` gives it an empty box of that size. The Storybook check measures each control with `elementFromPoint`. |
| A click box that makes a layer | The first two versions of `brne-reach` had a `position`. A Button then lay over a header with no `z-index`, and an empty box above the words of a Button hid their tooltip. Four reviews did not see it. A comparison of pictures did. | The box is a float with negative margins, so it takes no space and makes no layer. `tools/skin-served.mjs` scrolls each control under such a header. |
| A size in square brackets | `h-[max(24px,var(--brne-button-sm-height))]` won over the `h-10` of an agent, because Tailwind sorts a class with `[` after the numbers. | Write the least size in the default: `h-(--brne-button-sm-height,max(24px,--spacing(7)))`. A class with `(` comes before the numbers. `tools/skin-served.mjs` checks it. |
| A least width on a flex item | `min-w` of 24 points on a tab made the tabs share the bar in equal parts, and a long name had no room. | A flex item with no `min-width` is never narrower than its text. A fixed one turns that rule off, so a tab and a Button have none. |
| A small size cuts the focus mark | The bar of Bevel had 4 points at its ends, and a focus mark needs 5. The bar cut the mark of each Button in it. The stories in the default look did not show it. | The least size of a bar is 5. Each story runs in each skin before a round ends. |
| A part has a transition class of its own | The mark of a SegmentedControl still moved with Reduce Motion, although it had `motion-reduce:transition-none`. A second class, for the time after the first draw, came later in the sheet and won. | One fixed rule with `!important` for each material. The Storybook check reads each element of each story with Reduce Motion on. |
| Two parts share a material | The handle of a Slider could not have the accent, because the same colour hides the knob of a Switch that is on. | A finer material for each one, with the shared one below it. |
| A handle has only a fill | The yellow handle of Terminal is clear on its own black. With the colours of another skin on the same surface, the contrast was 1.44. | The contrast check measures each surface with the colours of each skin. The handle has a line in `accentLine` now, which each palette keeps visible. |
| A size that a part holds in two places | A bigger Checkbox had the small tick, and the thumb of a wider Switch stopped before the end. | The part calculates the second size from the first one. |
| A widget author draws a surface by hand | The skin does not reach it. A scene is right to stay as it is. A home-made Card is not. | The author can put a material class on a box. The line in the agent guide is a later step. |

## In the sharing of a skin `skins.pitfalls.sharing`

| Pitfall | What happens | What holds it |
|---|---|---|
| Free CSS in a skin | It can hide the Remove button, or call an address on the same origin. | A skin holds data only. The contract refuses CSS, selectors, and addresses. |
| Valid data can do harm too | A blur of 400 points stops the window. | Each number has a limit. |
| A skin names the inside of a part | The part can never change again. GTK and MUI both had this problem. | A skin knows only materials, states, tones, and roles. |
| A later version adds a material | An old skin has no recipe for it. | A missing recipe comes from the base look. The file has a `version`. |
| A field that an older app does not know | The strict check refuses the whole skin with a message for a programmer. | The message names the field and asks for an update of the app. |
| A new rule refuses an old skin | A skin that a person has worn for a month stops at an update. | The skins of each round are frozen, and a test loads each of them. Make a check strict before the first skin is shared. After that, it needs a new `version`. |
| A rule of the loader has a cost | The contrast rule for a field made a quiet divider impossible, until the divider had a role of its own. | Build a real skin after each new rule. This one was found so. |
| A user skin in the hash of the shell | Each new skin makes each page stale, and each page builds again. | A skin is served, not built. The hash covers only the base look. |

## In the checks `skins.pitfalls.checks`

| Pitfall | What happens | What holds it |
|---|---|---|
| A test passes for another reason | The test of a glass bar expected a message about text. Another check gave the same words first. Without the glass check, the test still passed. | A test names the whole message. A review with a second model found it. |
| A check of one part at a time | It did not find the clash of two class names, because only a whole window loads both sheets. | A page in Chrome with both sheets showed it. The app itself was not run in this round. |
| A story shows the time | Two runs of the same code differ. The first run had 200 of 1307 pictures with a difference and no change. | The pixel check has a small tolerance, and takes a different picture again. |
| A page that shows only the parts in use | A danger box looked like each other box in Frost, and no part showed it. | The story `materials` shows each material in each tone. The contract now refuses a recipe that hides the tone. |
| A check has an exception | The contrast check looked at grey text only on the neutral tone. Grey text on the accent had a contrast of 1.2, and the check passed. | The check looks at each tone. Each exception that stays has a number and a name. |
| A check reads an old build | `tools/skin-served.mjs` tested the base look of an earlier build, and passed. | The check compares the build with the source first. |
| A font is in one sheet only | The title font of Plain came with the sheet of the app windows. A page that an agent built has another sheet, and the browser used the font of the computer with no error. | The compiled skin brings the font. `tools/skin-served.mjs` asks the browser if the font is loaded. |
| A person looks at one mode | A skin is right in light and unreadable in dark. | Each check runs in both modes. |
| A story compares fills | The Badge story failed in Terminal, because Terminal shows a tone with its line and its text. | A story compares the full look, not one property of it. |
| A story knows the height of the text | Seven stories expected lines of 20 points. They failed when a skin set its own text. | A story reads the height of a line from the text. |
| A check that can not fail | The check of a press outside a Button let go beside the window, so it passed with the fault in place. | Put the fault back one time, and see the check fail. |
| A story fits one font | A slot of the Stage became 2 points too narrow for its Button, because the letters of Terminal are wider. | The Storybook check runs each story in each skin. |
| Real widgets | A page from before this work has only four of the old class names. | Nothing yet. The app must serve the base look and a map of the old names to such a page. `materials.compile` tells how. |
