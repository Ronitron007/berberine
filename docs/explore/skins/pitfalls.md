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
| A pill corner on a field with many lines | The text runs into the curve. | The corner of a field stops at 16 points. Only a thumb can be a full circle. |

## In the recipes `skins.pitfalls.recipes`

| Pitfall | What happens | What holds it |
|---|---|---|
| A recipe ignores the tone | The text of an accent box is white on white. This happened in the first draft of Frost, and the picture did not show it. | The contrast spec reads each skin, material, state, and tone. |
| A skin names a material and leaves out a state | The rest rule of the skin beats the hover rule of the base look, so the control feels dead. | The contract asks for each state of a material that a skin names. A chosen state must change something. |
| Small text on a new fill | A chosen row turns dark, its title turns white, and its grey note stays grey. | A material that changes its ink also gives the grey text a new value. A child does not set its own ink. |
| The colours of one skin on the surface of another | 18 mixes hid a text or a thumb. Most of them used a bright accent as text. | The contrast spec reads each mix of colours and surface, in both modes. |
| Two roles with one meaning in one skin | The warning dot used the accent colour. In Terminal the accent is green, so a warning looked like a success. | The warning dot has its own colour, which follows the warning role. |
| A palette with few hues | In Terminal, success and the accent were the same green, so two series of a chart looked alike. | The contrast spec measures how far apart the chart colours are, and the dots of a state. |
| A sheen under the text | The fill passes the contrast check, and the bright end of the sheen does not. | The contrast spec checks each stop of a sheen. |
| Accent as text | A yellow accent is a good fill and bad text. | The tone has a key of its own for text, `mark`. It points at the line of the accent, which is dark enough. |
| Blur needs something behind it | A widget window has only the page behind a Card. Glass looks flat there. | Frost makes its depth from light and shadow, and uses blur only as an extra. |
| The letter case of a control reaches a title | The title of a Card changed when the Card used the material of a control. | A Card is a `plate`. Only the control materials set the letter case. |
| A skin draws no fill | The main Button and a plain Button looked the same in Terminal. | The rest look of Terminal has a small tint of the tone. A person must look at each new skin, because no check finds this. |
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
| A widget author draws a surface by hand | The skin does not reach it. A scene is right to stay as it is. A home-made Card is not. | The author can put a material class on a box. The line in the agent guide is a later step. |

## In the sharing of a skin `skins.pitfalls.sharing`

| Pitfall | What happens | What holds it |
|---|---|---|
| Free CSS in a skin | It can hide the Remove button, or call an address on the same origin. | A skin holds data only. The contract refuses CSS, selectors, and addresses. |
| Valid data can do harm too | A blur of 400 points stops the window. | Each number has a limit. |
| A skin names the inside of a part | The part can never change again. GTK and MUI both had this problem. | A skin knows only materials, states, tones, and roles. |
| A later version adds a material | An old skin has no recipe for it. | A missing recipe comes from the base look. The file has a `version`. |
| A user skin in the hash of the shell | Each new skin makes each page stale, and each page builds again. | A skin is served, not built. The hash covers only the base look. |

## In the checks `skins.pitfalls.checks`

| Pitfall | What happens | What holds it |
|---|---|---|
| A story shows the time | Two runs of the same code differ. The first run had 200 of 1307 pictures with a difference and no change. | The pixel check has a small tolerance, and takes a different picture again. |
| A page that shows only the parts in use | A danger box looked like each other box in Frost, and no part showed it. | The story `materials` shows each material in each tone. The contract now refuses a recipe that hides the tone. |
| A check has an exception | The contrast check looked at grey text only on the neutral tone. Grey text on the accent had a contrast of 1.2, and the check passed. | The check looks at each tone. Each exception that stays has a number and a name. |
| A check reads an old build | `tools/skin-served.mjs` tested the base look of an earlier build, and passed. | The check compares the build with the source first. |
| A person looks at one mode | A skin is right in light and unreadable in dark. | Each check runs in both modes. |
| A story compares fills | The Badge story failed in Terminal, because Terminal shows a tone with its line and its text. | A story compares the full look, not one property of it. |
| A story fits one font | A slot of the Stage became 2 points too narrow for its Button, because the letters of Terminal are wider. | The Storybook check runs each story in each skin. |
| Real widgets | A page from before this work has only four of the old class names. | Nothing yet. The app must serve the base look and a map of the old names to such a page. `materials.compile` tells how. |
