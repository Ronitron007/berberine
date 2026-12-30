# Plan for skin materials `materials.plan`

This plan implements `docs/specs/skin-materials.md`. All units land in one PR, because this work has one branch. Each unit is one commit or more, and each unit has a check that can fail.

## Prior work `materials.plan.prior`

- `docs/explore/skins/levels.md` has the study of the levels and the outside systems.

- No package compiles a skin of materials, and no package limits a skin that a person shares. That part is ours, and it is small.

- `zod` checks a skin file. The shell depends on it already. A recipe holds numbers and role names, not CSS text. Thus the check needs no CSS parser.

- `style-dictionary` keeps the colours of the base look (`skins.plan.tool`).

## Units `materials.plan.units`

| Unit | Change | Check | Mutant that must fail the check |
|---|---|---|---|
| `materials.contract` | `berberine/shell/src/skin/contract.ts` and `compile.ts`: the materials, the states, the tones, the roles, the schema, and the CSS | A new spec of the shell compiles each skin and compares each material and state with the contract | A state goes out of a recipe. A shadow has a blur of 9999. |
| `materials.base_look` | The base look as a skin file. The script `skins` writes its sheet, and `page.css` and `styles.css` import it. | The spec compares the sheet in git with a new run | A hand edit of the sheet |
| `materials.parts` | Each part takes its surfaces from a material. The copied class strings go away. | The pixel check of `materials.base` for all stories in both modes. `tools/brand-classes.mjs` refuses a part that draws its own surface. | A Button gets `bg-card` back. The shadow of `plate` changes by one point. |
| `materials.looks` | Four skins that differ as much as possible: `ink`, `bevel`, `frost`, and `terminal` | The contrast spec runs each pair on each skin in both modes. `berberine/storybook/check.mjs` runs each story in each skin. | The muted text of a skin becomes lighter |
| `materials.demo` | Storybook: a dropdown for the skin, one for the mode, and one for each layer. A page with all the skins next to each other. | The stories render with no error. The session looks at each skin. | None |
| `materials.proof` | No code in the app. A page that an agent built before this work gets a served sheet. | A screenshot of a real built page in each skin, with no new build | None |

## Order `materials.plan.order`

```mermaid
flowchart LR
  A[materials.contract] --> B[materials.base_look]
  B --> C[materials.parts]
  B --> D[materials.looks]
  D --> E[materials.demo]
  C --> F[materials.proof]
  D --> F
```
